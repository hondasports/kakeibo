/**
 * 管理者画面からのシステム招待の流れ（Clerkの呼び出しとConvexの確定を順に行う）。
 * Convexの query / mutation（serviceInvitation.ts）とClerkをポートとして受け取り、
 * action（convex/systemAdminInvitationAction.ts）が実装を渡す。
 */
import { ConvexError } from "convex/values";
import type { TransactionalEmailJobStatus } from "../../domain/email/model";
import {
  SERVICE_INVITATION_ERRORS,
  SERVICE_INVITATION_EXPIRES_IN_DAYS,
  SERVICE_INVITATION_SOURCE,
  canResendInvitation,
  canRevokeInvitation,
  classifyInvitationOrigin,
  describeClerkCreateInvitationError,
  isServiceInvitationStatus,
  type ServiceInvitationOrigin,
  type ServiceInvitationStatus,
} from "../../domain/systemAdmin/serviceInvitation";

/** Clerkの招待のうち、このフローが使う項目。 */
export type ClerkInvitationSnapshot = {
  id: string;
  emailAddress: string;
  status: string;
  publicMetadata: Record<string, unknown> | null;
  /** Unixミリ秒。 */
  createdAt: number;
  /** Unixミリ秒。SDKの型には無く、レスポンスの生データから読む。 */
  expiresAt: number | null;
  url?: string;
};

export type ClerkInvitationPort = {
  createInvitation(params: {
    emailAddress: string;
    redirectUrl: string;
    expiresInDays: number;
    notify: false;
    ignoreExisting: false;
    publicMetadata: Record<string, unknown>;
  }): Promise<{ id: string; url?: string }>;
  revokeInvitation(invitationId: string): Promise<unknown>;
  getInvitationList(params: {
    status?: ServiceInvitationStatus;
    query?: string;
    limit: number;
    offset: number;
  }): Promise<{ data: ClerkInvitationSnapshot[]; totalCount: number }>;
};

export type ServiceInvitationBackendPort = {
  authorize(): Promise<unknown>;
  prepareSend(args: { email: string; reason: string }): Promise<{ email: string; reason: string }>;
  prepareOperation(args: { reason: string }): Promise<{ reason: string }>;
  assertDeliverable(args: { email: string }): Promise<unknown>;
  commitSend(args: {
    clerkInvitationId: string;
    email: string;
    invitationUrl: string;
    reason: string;
  }): Promise<unknown>;
  commitResend(args: {
    clerkInvitationId: string;
    email: string;
    invitationUrl: string;
    reason: string;
    nonce: string;
  }): Promise<unknown>;
  commitRevoke(args: {
    clerkInvitationId: string;
    email: string;
    reason: string;
  }): Promise<unknown>;
  findPendingGroupInvitation(args: {
    groupInvitationToken: string;
    clerkInvitationId: string;
  }): Promise<{ groupId: string; invitationId: string } | null>;
  /** グループ由来の招待の取り消し。既存の systemAdminPendingInvitationRevoke を通す。 */
  revokeGroupInvitation(args: {
    groupId: string;
    invitationId: string;
    reason: string;
  }): Promise<unknown>;
  enrichList(args: { clerkInvitationIds: string[]; groupIds: string[] }): Promise<{
    groupNames: Array<{ groupId: string; name: string }>;
    emailStatuses: Array<{
      clerkInvitationId: string;
      status: TransactionalEmailJobStatus;
      errorCode?: string;
      updatedAt: number;
    }>;
  }>;
};

export type ServiceInvitationFlowDeps = {
  backend: ServiceInvitationBackendPort;
  clerk: ClerkInvitationPort;
  /** 画面から渡された戻り先URLを検証して返す。不正なら日本語のエラーを投げる。 */
  buildRedirectUrl(rawRedirectUrl: string): string;
  /** 再送ごとに一意な値。 */
  createNonce(): string;
  warn(message: string, errorName: string): void;
};

const errorName = (error: unknown) => (error instanceof Error ? error.name : "UnknownError");

/** Clerkで作った招待を取り消す。失敗しても元のエラーを優先し、警告だけ残す。 */
async function revokeQuietly(deps: ServiceInvitationFlowDeps, clerkInvitationId: string) {
  try {
    await deps.clerk.revokeInvitation(clerkInvitationId);
  } catch (error) {
    deps.warn(
      "[systemAdmin.serviceInvitation] failed to revoke Clerk invitation",
      errorName(error),
    );
  }
}

/** Clerkに招待を作る。Clerkのエラーは日本語へ変換し、URLが無ければ作らなかったことにする。 */
async function createClerkInvitation(
  deps: ServiceInvitationFlowDeps,
  args: { email: string; redirectUrl: string },
): Promise<{ id: string; url: string }> {
  let created: { id: string; url?: string };
  try {
    created = await deps.clerk.createInvitation({
      emailAddress: args.email,
      redirectUrl: args.redirectUrl,
      expiresInDays: SERVICE_INVITATION_EXPIRES_IN_DAYS,
      notify: false,
      ignoreExisting: false,
      publicMetadata: { source: SERVICE_INVITATION_SOURCE },
    });
  } catch (error) {
    deps.warn("[systemAdmin.serviceInvitation] createInvitation failed", errorName(error));
    throw new ConvexError(describeClerkCreateInvitationError(error));
  }
  if (!created.url) {
    await revokeQuietly(deps, created.id);
    throw new ConvexError(SERVICE_INVITATION_ERRORS.missingUrl);
  }
  return { id: created.id, url: created.url };
}

/** IDでClerkの招待を1件探す（ClerkのAPIはID単独の取得が無いため、一覧をIDで絞る）。 */
async function findClerkInvitation(
  deps: ServiceInvitationFlowDeps,
  invitationId: string,
): Promise<ClerkInvitationSnapshot> {
  const { data } = await deps.clerk.getInvitationList({
    query: invitationId,
    limit: 10,
    offset: 0,
  });
  const found = data.find((invitation) => invitation.id === invitationId);
  if (!found) throw new ConvexError(SERVICE_INVITATION_ERRORS.notFound);
  return found;
}

function requirePending(invitation: ClerkInvitationSnapshot) {
  if (!isServiceInvitationStatus(invitation.status) || !canRevokeInvitation(invitation.status)) {
    throw new ConvexError(SERVICE_INVITATION_ERRORS.notPending);
  }
}

/**
 * システム招待を送る。
 * 1. 検証（メール・理由・登録済み・配信停止）→ 2. Clerkで招待作成（メールは送らない）→
 * 3. 送信ジョブと監査ログを確定。3が失敗したらClerkの招待を取り消して pending で残さない。
 */
export async function sendServiceInvitation(
  deps: ServiceInvitationFlowDeps,
  args: { email: string; reason: string; redirectUrl: string },
): Promise<{ clerkInvitationId: string }> {
  const prepared = await deps.backend.prepareSend({ email: args.email, reason: args.reason });
  const redirectUrl = deps.buildRedirectUrl(args.redirectUrl);
  const created = await createClerkInvitation(deps, { email: prepared.email, redirectUrl });
  try {
    await deps.backend.commitSend({
      clerkInvitationId: created.id,
      email: prepared.email,
      invitationUrl: created.url,
      reason: prepared.reason,
    });
  } catch (error) {
    deps.warn(
      "[systemAdmin.serviceInvitation] commit failed after createInvitation",
      errorName(error),
    );
    await revokeQuietly(deps, created.id);
    throw new ConvexError(SERVICE_INVITATION_ERRORS.enqueueFailed);
  }
  return { clerkInvitationId: created.id };
}

/**
 * 招待を取り消す。グループ由来で groupInvitations が pending なら既存の取り消しへ回し、
 * それ以外（管理者・不明な出所）はClerkを取り消して監査ログを残す。
 */
export async function revokeServiceInvitation(
  deps: ServiceInvitationFlowDeps,
  args: { invitationId: string; reason: string },
): Promise<null> {
  const { reason } = await deps.backend.prepareOperation({ reason: args.reason });
  const invitation = await findClerkInvitation(deps, args.invitationId);
  requirePending(invitation);

  const origin = classifyInvitationOrigin(invitation.publicMetadata);
  if (origin.kind === "group" && origin.token) {
    const groupInvitation = await deps.backend.findPendingGroupInvitation({
      groupInvitationToken: origin.token,
      clerkInvitationId: invitation.id,
    });
    if (groupInvitation) {
      await deps.backend.revokeGroupInvitation({ ...groupInvitation, reason });
      return null;
    }
  }

  try {
    await deps.clerk.revokeInvitation(invitation.id);
  } catch (error) {
    deps.warn("[systemAdmin.serviceInvitation] revokeInvitation failed", errorName(error));
    throw new ConvexError(SERVICE_INVITATION_ERRORS.revokeFailed);
  }
  await deps.backend.commitRevoke({
    clerkInvitationId: invitation.id,
    email: invitation.emailAddress,
    reason,
  });
  return null;
}

/**
 * pendingの招待のメールだけを再送する。
 * Clerkが url を返していればその url で送信ジョブを作り直す。url が無ければ旧招待を取り消し、
 * 同じ条件で作り直した新しい url で送る。グループ由来の招待は対象外。
 */
export async function resendServiceInvitation(
  deps: ServiceInvitationFlowDeps,
  args: { invitationId: string; reason: string; redirectUrl: string },
): Promise<{ clerkInvitationId: string; recreated: boolean }> {
  const { reason } = await deps.backend.prepareOperation({ reason: args.reason });
  const invitation = await findClerkInvitation(deps, args.invitationId);
  requirePending(invitation);
  if (!canResendInvitation("pending", classifyInvitationOrigin(invitation.publicMetadata))) {
    throw new ConvexError(SERVICE_INVITATION_ERRORS.groupResendUnsupported);
  }
  await deps.backend.assertDeliverable({ email: invitation.emailAddress });

  let target = { id: invitation.id, url: invitation.url };
  let recreated = false;
  if (!target.url) {
    const redirectUrl = deps.buildRedirectUrl(args.redirectUrl);
    try {
      await deps.clerk.revokeInvitation(invitation.id);
    } catch (error) {
      deps.warn("[systemAdmin.serviceInvitation] revoke before recreate failed", errorName(error));
      throw new ConvexError(SERVICE_INVITATION_ERRORS.resendFailed);
    }
    try {
      target = await createClerkInvitation(deps, { email: invitation.emailAddress, redirectUrl });
    } catch (error) {
      if (error instanceof ConvexError) {
        throw new ConvexError(
          `${SERVICE_INVITATION_ERRORS.recreateFailed}（${String(error.data)}）`,
        );
      }
      throw error;
    }
    recreated = true;
  }

  try {
    await deps.backend.commitResend({
      clerkInvitationId: target.id,
      email: invitation.emailAddress,
      invitationUrl: target.url as string,
      reason,
      nonce: deps.createNonce(),
    });
  } catch (error) {
    deps.warn("[systemAdmin.serviceInvitation] commit failed after resend", errorName(error));
    if (recreated) await revokeQuietly(deps, target.id);
    throw new ConvexError(SERVICE_INVITATION_ERRORS.resendFailed);
  }
  return { clerkInvitationId: target.id, recreated };
}

export type ServiceInvitationListItem = {
  id: string;
  email: string;
  status: string;
  origin: ServiceInvitationOrigin["kind"];
  groupName: string | null;
  createdAt: number;
  expiresAt: number | null;
  emailStatus: { status: TransactionalEmailJobStatus; errorCode?: string } | null;
  canResend: boolean;
  canRevoke: boolean;
};

const MAX_LIST_LIMIT = 50;

/** Clerkの招待を一覧にし、招待元のグループ名と送信ジョブの状況を足す。 */
export async function listServiceInvitations(
  deps: ServiceInvitationFlowDeps,
  args: { status?: ServiceInvitationStatus; query?: string; limit: number; offset: number },
): Promise<{ items: ServiceInvitationListItem[]; totalCount: number }> {
  await deps.backend.authorize();
  const limit = Math.min(Math.max(Math.trunc(args.limit), 1), MAX_LIST_LIMIT);
  const offset = Math.max(Math.trunc(args.offset), 0);
  const query = args.query?.trim();
  const { data, totalCount } = await deps.clerk.getInvitationList({
    ...(args.status === undefined ? {} : { status: args.status }),
    ...(query ? { query } : {}),
    limit,
    offset,
  });

  const origins = new Map(data.map((i) => [i.id, classifyInvitationOrigin(i.publicMetadata)]));
  const groupIds = [...origins.values()].flatMap((o) => (o.kind === "group" ? [o.groupId] : []));
  const enrichment = await deps.backend.enrichList({
    clerkInvitationIds: data.map((i) => i.id),
    groupIds,
  });
  const groupNames = new Map(enrichment.groupNames.map((g) => [g.groupId, g.name]));
  const emailStatuses = new Map(enrichment.emailStatuses.map((e) => [e.clerkInvitationId, e]));

  const items = data.map((invitation): ServiceInvitationListItem => {
    const origin = origins.get(invitation.id) ?? { kind: "unknown" as const };
    const known = isServiceInvitationStatus(invitation.status);
    const emailStatus = emailStatuses.get(invitation.id);
    return {
      id: invitation.id,
      email: invitation.emailAddress,
      status: invitation.status,
      origin: origin.kind,
      groupName: origin.kind === "group" ? (groupNames.get(origin.groupId) ?? null) : null,
      createdAt: invitation.createdAt,
      expiresAt: invitation.expiresAt,
      emailStatus: emailStatus
        ? {
            status: emailStatus.status,
            ...(emailStatus.errorCode === undefined ? {} : { errorCode: emailStatus.errorCode }),
          }
        : null,
      canResend: known && canResendInvitation(invitation.status as ServiceInvitationStatus, origin),
      canRevoke: known && canRevokeInvitation(invitation.status as ServiceInvitationStatus),
    };
  });
  return { items, totalCount };
}
