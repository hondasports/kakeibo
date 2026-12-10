/**
 * 管理者画面からのシステム招待の流れ（Clerkの呼び出しとConvexの確定を順に行う）。
 * Convexの query / mutation（serviceInvitation.ts）とClerkをポートとして受け取り、
 * action（convex/systemAdminInvitationAction.ts）が実装を渡す。
 */
import { ConvexError } from "convex/values";
import type { TransactionalEmailJobStatus } from "../../domain/email/model";
import { hashSearchQuery } from "../../domain/systemAdmin/searchQuery";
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
    expiresAt?: number;
    previousClerkInvitationId?: string;
    revokeOperationId?: string;
    recreated?: boolean;
  }): Promise<unknown>;
  beginRevoke(args: {
    operationId: string;
    clerkInvitationId: string;
    email: string;
    reason: string;
  }): Promise<{ operationId: string; status: string }>;
  finalizeRevoke(args: { operationId: string }): Promise<unknown>;
  findRevokeOperation(args: {
    clerkInvitationId: string;
  }): Promise<{ operationId: string; status: string } | null>;
  /** 招待の未送信の送信ジョブを終了させる（再送の確定後に取り消しが分かったとき）。 */
  cancelEmailJobs(args: { clerkInvitationId: string }): Promise<unknown>;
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
  enrichList(args: {
    clerkInvitationIds: string[];
    groupIds: string[];
    queryHash: string;
    resultCount: number;
  }): Promise<{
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

/**
 * Clerkで作った招待を取り消す。失敗しても例外は投げず、成否を返す。
 * 警告には招待IDだけを出す（招待URL・メールアドレスは出さない）。
 */
async function revokeQuietly(
  deps: ServiceInvitationFlowDeps,
  clerkInvitationId: string,
): Promise<boolean> {
  try {
    await deps.clerk.revokeInvitation(clerkInvitationId);
    return true;
  } catch (error) {
    deps.warn(
      `[systemAdmin.serviceInvitation] failed to revoke Clerk invitation id=${clerkInvitationId}`,
      errorName(error),
    );
    return false;
  }
}

/** 開始済みの取り消し操作を確定する。冪等なので、障害時は同じoperationIdで再試行できる。 */
async function finalizeRevokeOperationWithRetry(
  deps: ServiceInvitationFlowDeps,
  operationId: string,
  clerkInvitationId: string,
): Promise<boolean> {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await deps.backend.finalizeRevoke({ operationId });
      return true;
    } catch (error) {
      deps.warn(
        `[systemAdmin.serviceInvitation] finalizeRevoke failed (attempt ${attempt}) operationId=${operationId} id=${clerkInvitationId}`,
        errorName(error),
      );
    }
  }
  return false;
}

async function finalizeStartedRevokeOperation(
  deps: ServiceInvitationFlowDeps,
  clerkInvitationId: string,
): Promise<void> {
  const operation = await deps.backend.findRevokeOperation({ clerkInvitationId });
  if (operation?.status !== "started") return;
  await finalizeRevokeOperationWithRetry(deps, operation.operationId, clerkInvitationId);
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
    const revoked = await revokeQuietly(deps, created.id);
    throw new ConvexError(
      revoked ? SERVICE_INVITATION_ERRORS.missingUrl : SERVICE_INVITATION_ERRORS.rollbackFailed,
    );
  }
  return { id: created.id, url: created.url };
}

/** IDでClerkの招待を1件探す（ClerkのAPIはID単独の取得が無いため、一覧をIDで絞る）。 */
async function findClerkInvitation(
  deps: ServiceInvitationFlowDeps,
  invitationId: string,
  status?: ServiceInvitationStatus,
): Promise<ClerkInvitationSnapshot> {
  const { data } = await deps.clerk.getInvitationList({
    query: invitationId,
    ...(status === undefined ? {} : { status }),
    limit: 10,
    offset: 0,
  });
  const found = data.find((invitation) => invitation.id === invitationId);
  if (!found) throw new ConvexError(SERVICE_INVITATION_ERRORS.notFound);
  return found;
}

/**
 * 取り消し対象の招待を探す。Clerkの一覧が状態未指定のとき取り消し済みを返さない場合に備え、
 * 開始済みの取り消し操作がある招待だけ revoked で引き直す（Clerkの既定の挙動は未確認）。
 */
async function findInvitationForRevoke(
  deps: ServiceInvitationFlowDeps,
  invitationId: string,
): Promise<ClerkInvitationSnapshot> {
  try {
    return await findClerkInvitation(deps, invitationId);
  } catch (error) {
    if (!(error instanceof ConvexError && error.data === SERVICE_INVITATION_ERRORS.notFound)) {
      throw error;
    }
    const operation = await deps.backend.findRevokeOperation({ clerkInvitationId: invitationId });
    if (operation === null) throw error;
    return await findClerkInvitation(deps, invitationId, "revoked");
  }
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
    const revoked = await revokeQuietly(deps, created.id);
    if (
      error instanceof ConvexError &&
      error.data === SERVICE_INVITATION_ERRORS.revokedDuringResend
    ) {
      // 取り消した側のClerk呼び出しが失敗しても、こちらの補償取り消しが通ったなら、
      // 開始済みの取り消し操作を同じIDで確定して監査を残す（確定は冪等）。
      if (revoked) await finalizeStartedRevokeOperation(deps, created.id);
      throw new ConvexError(SERVICE_INVITATION_ERRORS.revokedDuringResend);
    }
    throw new ConvexError(
      revoked ? SERVICE_INVITATION_ERRORS.enqueueFailed : SERVICE_INVITATION_ERRORS.rollbackFailed,
    );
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
  const invitation = await findInvitationForRevoke(deps, args.invitationId);
  if (!isServiceInvitationStatus(invitation.status) || !canRevokeInvitation(invitation.status)) {
    // Clerkでは取り消し済みだがConvex確定だけ残っている場合、同じoperationIdで回復する。
    if (invitation.status === "revoked") {
      const operation = await deps.backend.findRevokeOperation({
        clerkInvitationId: invitation.id,
      });
      if (operation !== null) {
        if (
          operation.status === "completed" ||
          (await finalizeRevokeOperationWithRetry(deps, operation.operationId, invitation.id))
        ) {
          return null;
        }
        throw new ConvexError(SERVICE_INVITATION_ERRORS.revokeAuditFailed);
      }
    }
    throw new ConvexError(SERVICE_INVITATION_ERRORS.notPending);
  }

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

  const operation = await deps.backend.beginRevoke({
    operationId: `revoke:${deps.createNonce()}`,
    clerkInvitationId: invitation.id,
    email: invitation.emailAddress,
    reason,
  });
  try {
    await deps.clerk.revokeInvitation(invitation.id);
  } catch (error) {
    deps.warn("[systemAdmin.serviceInvitation] revokeInvitation failed", errorName(error));
    throw new ConvexError(SERVICE_INVITATION_ERRORS.revokeFailed);
  }
  const recorded = await finalizeRevokeOperationWithRetry(
    deps,
    operation.operationId,
    invitation.id,
  );
  if (!recorded) throw new ConvexError(SERVICE_INVITATION_ERRORS.revokeAuditFailed);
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

  if (invitation.url) {
    // 取り消しとの競合を狭めるため、確定の直前にもう一度 pending か確認する。
    requirePending(await findClerkInvitation(deps, invitation.id));
    await commitResendOrThrow(deps, {
      clerkInvitationId: invitation.id,
      email: invitation.emailAddress,
      invitationUrl: invitation.url,
      reason,
      ...(invitation.expiresAt === null ? {} : { expiresAt: invitation.expiresAt }),
    });
    return { clerkInvitationId: invitation.id, recreated: false };
  }
  return await recreateAndResend(deps, { invitation, reason, redirectUrl: args.redirectUrl });
}

/** 既存の url で送信ジョブを確定する。失敗しても招待には触れない。 */
async function commitResendOrThrow(
  deps: ServiceInvitationFlowDeps,
  args: {
    clerkInvitationId: string;
    email: string;
    invitationUrl: string;
    reason: string;
    expiresAt?: number;
  },
) {
  try {
    await deps.backend.commitResend({ ...args, nonce: deps.createNonce() });
  } catch (error) {
    if (
      error instanceof ConvexError &&
      (error.data === SERVICE_INVITATION_ERRORS.resendLimitReached ||
        error.data === SERVICE_INVITATION_ERRORS.revokedDuringResend)
    ) {
      throw error;
    }
    deps.warn(
      `[systemAdmin.serviceInvitation] commit failed after resend id=${args.clerkInvitationId}`,
      errorName(error),
    );
    throw new ConvexError(SERVICE_INVITATION_ERRORS.resendFailed);
  }
  await ensureStillPendingAfterCommit(deps, args.clerkInvitationId);
}

/**
 * 再送の確定後に、招待がまだ pending か確認する。確定の前の再確認と確定の間に取り消された場合、
 * 取り消し側は今作ったジョブを止められないので、ここで止めて利用者へ伝える。
 * Clerkを読めないときは判定できないため、そのまま成功にする（警告だけ残す）。
 */
async function ensureStillPendingAfterCommit(
  deps: ServiceInvitationFlowDeps,
  clerkInvitationId: string,
) {
  let stillPending: boolean;
  try {
    const current = await findClerkInvitation(deps, clerkInvitationId);
    stillPending = current.status === "pending";
  } catch (error) {
    if (error instanceof ConvexError && error.data === SERVICE_INVITATION_ERRORS.notFound) {
      stillPending = false;
    } else {
      deps.warn(
        `[systemAdmin.serviceInvitation] failed to re-check invitation after resend id=${clerkInvitationId}`,
        errorName(error),
      );
      return;
    }
  }
  if (stillPending) return;
  await deps.backend.cancelEmailJobs({ clerkInvitationId });
  throw new ConvexError(SERVICE_INVITATION_ERRORS.revokedDuringResend);
}

/**
 * url が無い招待の再送。旧招待を取り消してから同じ条件で作り直し、新しい url で送る。
 * （ignoreExisting:false のため、同じアドレスの pending が残っていると作成を拒否されうるので、取り消しが先。）
 * 取り消した後の失敗では、取り消した事実を監査に残し、やり直しを案内する。
 */
async function recreateAndResend(
  deps: ServiceInvitationFlowDeps,
  args: { invitation: ClerkInvitationSnapshot; reason: string; redirectUrl: string },
): Promise<{ clerkInvitationId: string; recreated: boolean }> {
  const { invitation, reason } = args;
  const redirectUrl = deps.buildRedirectUrl(args.redirectUrl);
  const operation = await deps.backend.beginRevoke({
    operationId: `revoke:${deps.createNonce()}`,
    clerkInvitationId: invitation.id,
    email: invitation.emailAddress,
    reason,
  });
  try {
    await deps.clerk.revokeInvitation(invitation.id);
  } catch (error) {
    deps.warn(
      `[systemAdmin.serviceInvitation] revoke before recreate failed id=${invitation.id}`,
      errorName(error),
    );
    throw new ConvexError(SERVICE_INVITATION_ERRORS.resendFailed);
  }
  const recordOldRevoked = () =>
    finalizeRevokeOperationWithRetry(deps, operation.operationId, invitation.id);

  let created: { id: string; url: string };
  try {
    created = await createClerkInvitation(deps, { email: invitation.emailAddress, redirectUrl });
  } catch (error) {
    await recordOldRevoked();
    // 作成直後のURL欠落で、作った招待の取り消しにも失敗したときは、新しい招待が残りうる。
    const mayRemain =
      error instanceof ConvexError && error.data === SERVICE_INVITATION_ERRORS.rollbackFailed;
    throw new ConvexError(
      mayRemain
        ? SERVICE_INVITATION_ERRORS.rollbackFailed
        : SERVICE_INVITATION_ERRORS.recreateFailed,
    );
  }
  try {
    await deps.backend.commitResend({
      clerkInvitationId: created.id,
      email: invitation.emailAddress,
      invitationUrl: created.url,
      reason,
      nonce: deps.createNonce(),
      // 旧招待の取り消しも、この確定で監査に残す。
      previousClerkInvitationId: invitation.id,
      revokeOperationId: operation.operationId,
      recreated: true,
    });
  } catch (error) {
    deps.warn(
      `[systemAdmin.serviceInvitation] commit failed after recreate id=${created.id}`,
      errorName(error),
    );
    await recordOldRevoked();
    const revoked = await revokeQuietly(deps, created.id);
    throw new ConvexError(
      revoked ? SERVICE_INVITATION_ERRORS.recreateFailed : SERVICE_INVITATION_ERRORS.rollbackFailed,
    );
  }
  return { clerkInvitationId: created.id, recreated: true };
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
const DEFAULT_LIST_LIMIT = 20;

/** Clerkの招待を一覧にし、招待元のグループ名と送信ジョブの状況を足す。 */
export async function listServiceInvitations(
  deps: ServiceInvitationFlowDeps,
  args: { status?: ServiceInvitationStatus; query?: string; limit: number; offset: number },
): Promise<{ items: ServiceInvitationListItem[]; totalCount: number }> {
  await deps.backend.authorize();
  // NaN・Infinity は v.number() を通るため、Clerkへ渡す前に有限な範囲へ丸める。
  const limit = Number.isFinite(args.limit)
    ? Math.min(Math.max(Math.trunc(args.limit), 1), MAX_LIST_LIMIT)
    : DEFAULT_LIST_LIMIT;
  const offset = Number.isFinite(args.offset) ? Math.max(Math.trunc(args.offset), 0) : 0;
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
    queryHash: await hashSearchQuery(args.query ?? ""),
    resultCount: data.length,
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
