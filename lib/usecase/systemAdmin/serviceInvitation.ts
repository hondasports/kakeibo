/**
 * 管理者画面からのシステム招待のうち、Convex（query / mutation）側で行う処理。
 * Clerkの呼び出しは serviceInvitationFlow.ts（action側）が行い、ここは認可・検証・送信ジョブ作成・監査ログを担当する。
 * 招待の状態の正本はClerkで、ここには台帳を持たない。
 */
import { ConvexError } from "convex/values";
import type { UserDirectoryRead } from "../../domain/groups/userDirectory";
import type { GroupInvitationReadRepository } from "../../domain/groups/groupInvitationRepository";
import {
  ClerkInvitationDomainError,
  resolveInvitationEmail,
} from "../../domain/groups/invitationFlow";
import type { EmailSuppressionStore } from "../../domain/email/store";
import type { TransactionalEmailJobStatus } from "../../domain/email/model";
import { resolveNotificationEnabled } from "../../domain/notifications/model";
import type { NotificationSettingReader } from "../../domain/notifications/store";
import type { SystemAdminAuditLogStore } from "../../domain/systemAdmin/auditLog";
import type { SystemAdminReadStore } from "../../domain/systemAdmin/systemAdminStore";
import {
  SERVICE_INVITATION_ERRORS,
  MAX_INVITATION_EMAIL_JOBS,
  SERVICE_INVITATION_EXPIRES_IN_DAYS,
  SERVICE_INVITATION_REVOCATION_OPERATION_TYPE,
  invitationEmailJobKey,
  type ServiceInvitationRevocationOperationStatus,
} from "../../domain/systemAdmin/serviceInvitation";
import { normalizeEmail } from "../../domain/users/email";
import { enqueueTransactionalEmailJob, type EnqueueJobDeps } from "../email/enqueueJob";
import { requireSystemAdminActor } from "./actor";
import { requireNormalizedReason } from "./reason";

type AuthDeps = {
  admins: Pick<SystemAdminReadStore, "findByUserDocId">;
  users: Pick<UserDirectoryRead, "findByUserId" | "findByEmail">;
};

export type ServiceInvitationPrepareDeps = AuthDeps & {
  suppressions: Pick<EmailSuppressionStore, "findByNormalizedEmail">;
  notificationSettings: Pick<NotificationSettingReader, "findByTypeAndChannel">;
};

export type ServiceInvitationCommitDeps = AuthDeps & {
  auditLogs: Pick<SystemAdminAuditLogStore, "insert">;
  email: EnqueueJobDeps;
  /** 取り消した招待の、まだ送信開始前の送信ジョブ（queued / retrying）を終了させる。 */
  openEmailJobs: {
    cancelOpen(clerkInvitationId: string, now: number): Promise<number>;
    count(clerkInvitationId: string): Promise<number>;
    nextSequence(clerkInvitationId: string, now: number): Promise<number>;
  };
  /** Clerkへの取り消し要求とConvex確定の間を回復する操作記録。招待台帳ではない。 */
  revocationOperations: {
    findLatestRevocation(
      clerkInvitationId: string,
    ): Promise<ServiceInvitationRevocationOperation | null>;
    findByOperationId(operationId: string): Promise<ServiceInvitationRevocationOperation | null>;
    insertStarted(args: {
      operationId: string;
      clerkInvitationId: string;
      email: string;
      actorUserId: string;
      reason: string;
      now: number;
    }): Promise<ServiceInvitationRevocationOperation>;
    markCompleted(
      operationId: string,
      now: number,
    ): Promise<ServiceInvitationRevocationOperation | null>;
  };
};

export type ServiceInvitationRevocationOperation = {
  operationId: string;
  type: typeof SERVICE_INVITATION_REVOCATION_OPERATION_TYPE;
  clerkInvitationId: string;
  email: string;
  actorUserId: string;
  reason: string;
  status: ServiceInvitationRevocationOperationStatus;
  createdAt: number;
  updatedAt: number;
};

export type ServiceInvitationLookupDeps = AuthDeps & {
  invitations: Pick<GroupInvitationReadRepository, "findByToken">;
  groupNames: { findName(groupId: string): Promise<string | null> };
  emailStatuses: {
    findLatest(clerkInvitationId: string): Promise<{
      status: TransactionalEmailJobStatus;
      errorCode?: string;
      updatedAt: number;
    } | null>;
  };
};

/** 一覧のenrichで監査を書くために必要な依存（mutation）。 */
export type ServiceInvitationListEnrichDeps = ServiceInvitationLookupDeps & {
  auditLogs: {
    insert(fields: {
      action: "system_admin_service_invitation_searched";
      actorType: "system_admin";
      actorUserId: string;
      targetKind: "invitation";
      queryHash: string;
      resultCount: number;
      createdAt: number;
    }): Promise<unknown>;
  };
};

/** 招待先メールアドレスを検証して正規化する（Clerk呼び出しより前）。 */
function resolveEmailOrThrow(email: string): string {
  try {
    return resolveInvitationEmail(email);
  } catch (error) {
    if (error instanceof ClerkInvitationDomainError) throw new ConvexError(error.message);
    throw error;
  }
}

/** Convexに登録済み、または配信停止中のアドレスを拒否する。 */
async function assertRecipientAvailable(
  deps: Pick<ServiceInvitationPrepareDeps, "users" | "suppressions">,
  email: string,
  options: { checkRegistered: boolean },
) {
  if (options.checkRegistered && (await deps.users.findByEmail(email))) {
    throw new ConvexError(SERVICE_INVITATION_ERRORS.alreadyRegistered);
  }
  if (await deps.suppressions.findByNormalizedEmail(normalizeEmail(email) ?? "")) {
    throw new ConvexError(SERVICE_INVITATION_ERRORS.suppressed);
  }
}

/** service_invitation のメール送信が管理者設定で有効かを確認する。 */
async function assertServiceInvitationEmailEnabled(
  deps: Pick<ServiceInvitationPrepareDeps, "notificationSettings">,
): Promise<void> {
  const setting = await deps.notificationSettings.findByTypeAndChannel(
    "service_invitation",
    "email",
  );
  const enabled = resolveNotificationEnabled({
    type: "service_invitation",
    channel: "email",
    configuredEnabled: setting?.enabled,
  });
  if (!enabled) {
    throw new ConvexError(SERVICE_INVITATION_ERRORS.emailDisabled);
  }
}

/** システム管理者であることを確認する（一覧の取得前に使う）。 */
export async function authorizeServiceInvitationAdmin(
  deps: AuthDeps,
  args: { tokenIdentifier: string },
): Promise<null> {
  await requireSystemAdminActor(deps, args.tokenIdentifier);
  return null;
}

/** 送信の前提を確認する。Clerkの招待を作る前に、メール形式・理由・登録済み・配信停止を検査する。 */
export async function prepareServiceInvitationSend(
  deps: ServiceInvitationPrepareDeps,
  args: { tokenIdentifier: string; email: string; reason: string },
): Promise<{ email: string; reason: string }> {
  await requireSystemAdminActor(deps, args.tokenIdentifier);
  const reason = requireNormalizedReason(args.reason);
  const email = resolveEmailOrThrow(args.email);
  await assertServiceInvitationEmailEnabled(deps);
  await assertRecipientAvailable(deps, email, { checkRegistered: true });
  return { email, reason };
}

/** 取り消し・再送の前提を確認する（管理者であることと理由）。 */
export async function prepareServiceInvitationOperation(
  deps: AuthDeps,
  args: { tokenIdentifier: string; reason: string },
): Promise<{ reason: string }> {
  await requireSystemAdminActor(deps, args.tokenIdentifier);
  return { reason: requireNormalizedReason(args.reason) };
}

/** 再送先（Clerkの招待のメールアドレス）が配信停止でないことを確認する。 */
export async function assertServiceInvitationRecipientDeliverable(
  deps: ServiceInvitationPrepareDeps,
  args: { tokenIdentifier: string; email: string },
): Promise<null> {
  await requireSystemAdminActor(deps, args.tokenIdentifier);
  await assertServiceInvitationEmailEnabled(deps);
  await assertRecipientAvailable(deps, resolveEmailOrThrow(args.email), { checkRegistered: false });
  return null;
}

async function enqueueInvitationEmail(
  deps: ServiceInvitationCommitDeps,
  args: {
    email: string;
    invitationUrl: string;
    clerkInvitationId: string;
    jobKeySuffix: string;
    /** メールに案内する期限。新規なら有効日数、既存の再送なら実際の期限、不明なら期間を案内しない。 */
    expiry: { expiresInDays: number } | { expiresAt: number } | "unknown";
  },
) {
  const invitationJobSequence = await deps.openEmailJobs.nextSequence(
    args.clerkInvitationId,
    Date.now(),
  );
  await enqueueTransactionalEmailJob(deps.email, {
    templateType: "service_invitation",
    payloadJson: JSON.stringify({
      invitationUrl: args.invitationUrl,
      ...(args.expiry === "unknown" ? {} : args.expiry),
    }),
    recipientEmail: args.email,
    businessDedupeKey: invitationEmailJobKey(args.clerkInvitationId, args.jobKeySuffix),
    invitationJobSequence,
  });
}

async function insertInvitationAudit(
  deps: Pick<ServiceInvitationCommitDeps, "auditLogs">,
  args: {
    action:
      | "system_admin_service_invitation_created"
      | "system_admin_service_invitation_revoked"
      | "system_admin_service_invitation_resent";
    actorUserId: string;
    clerkInvitationId: string;
    email: string;
    reason: string;
    result?: "success" | "denied";
  },
) {
  await deps.auditLogs.insert({
    action: args.action,
    actorType: "system_admin",
    actorUserId: args.actorUserId,
    targetKind: "invitation",
    targetId: args.clerkInvitationId,
    targetDisplayNameSnapshot: args.email,
    reason: args.reason,
    result: args.result ?? "success",
    createdAt: Date.now(),
  });
}

/**
 * 送信を確定する。送信ジョブの作成と監査ログを1つのmutationで行い、ジョブを作れなければ監査も残さない。
 * 失敗時の Clerk 招待の取り消しは呼び出し側（action）が行う。
 */
export async function commitServiceInvitationSend(
  deps: ServiceInvitationCommitDeps,
  args: {
    tokenIdentifier: string;
    clerkInvitationId: string;
    email: string;
    invitationUrl: string;
    reason: string;
  },
): Promise<null> {
  const actor = await requireSystemAdminActor(deps, args.tokenIdentifier);
  const reason = requireNormalizedReason(args.reason);
  const email = resolveEmailOrThrow(args.email);
  // Clerkでの作成からこの確定までに別の管理者が取り消しを始めていたら、取り消し側はまだ無い
  // 送信ジョブを止められない。再送と同じく、同じmutationで調停して取り消し済みのURLを送らない。
  if (await deps.revocationOperations.findLatestRevocation(args.clerkInvitationId)) {
    throw new ConvexError(SERVICE_INVITATION_ERRORS.revokedDuringResend);
  }
  await enqueueInvitationEmail(deps, {
    email,
    invitationUrl: args.invitationUrl,
    clerkInvitationId: args.clerkInvitationId,
    jobKeySuffix: "initial",
    expiry: { expiresInDays: SERVICE_INVITATION_EXPIRES_IN_DAYS },
  });
  await insertInvitationAudit(deps, {
    action: "system_admin_service_invitation_created",
    actorUserId: actor.user.docId,
    clerkInvitationId: args.clerkInvitationId,
    email,
    reason,
  });
  return null;
}

/** 再送を確定する。メールだけを再度送る送信ジョブと監査ログを作る。 */
export async function commitServiceInvitationResend(
  deps: ServiceInvitationCommitDeps,
  args: {
    tokenIdentifier: string;
    clerkInvitationId: string;
    email: string;
    invitationUrl: string;
    reason: string;
    /** 再送ごとに一意な値。同じ招待を複数回再送しても送信ジョブが重複扱いにならないようにする（buildResendNonce）。 */
    nonce: string;
    /** 既存のurlを再送するときの実際の有効期限（Unixミリ秒）。分からなければ省略し、メールは期間を案内しない。 */
    expiresAt?: number;
    /** urlが無く作り直したときの、取り消した旧招待のID。旧招待の取り消しを同じ確定で監査に残す。 */
    previousClerkInvitationId?: string;
    /** 旧招待の取り消し操作。指定時は操作完了も同じmutationで確定する。 */
    revokeOperationId?: string;
    /** 作り直した新しい招待か（新規の有効日数を案内する）。 */
    recreated?: boolean;
  },
): Promise<null> {
  const actor = await requireSystemAdminActor(deps, args.tokenIdentifier);
  const reason = requireNormalizedReason(args.reason);
  const email = resolveEmailOrThrow(args.email);
  // 送信状況を取り違えないよう、1つの招待のジョブ数を上限で抑える（一覧は全件から最新を選ぶ）。
  if ((await deps.openEmailJobs.count(args.clerkInvitationId)) >= MAX_INVITATION_EMAIL_JOBS) {
    throw new ConvexError(SERVICE_INVITATION_ERRORS.resendLimitReached);
  }
  // 取り消し操作の開始と再送ジョブの確定は同じConvex mutationで調停する。
  // started/completed が既にあれば、この招待では新しい送信ジョブを作らない。
  if (await deps.revocationOperations.findLatestRevocation(args.clerkInvitationId)) {
    throw new ConvexError(SERVICE_INVITATION_ERRORS.revokedDuringResend);
  }
  await enqueueInvitationEmail(deps, {
    email,
    invitationUrl: args.invitationUrl,
    clerkInvitationId: args.clerkInvitationId,
    jobKeySuffix: `resend:${args.nonce}`,
    expiry: args.recreated
      ? { expiresInDays: SERVICE_INVITATION_EXPIRES_IN_DAYS }
      : args.expiresAt === undefined
        ? "unknown"
        : { expiresAt: args.expiresAt },
  });
  if (args.previousClerkInvitationId) {
    if (!args.revokeOperationId) throw new ConvexError("取り消し操作が見つかりません");
    const operation = await deps.revocationOperations.findByOperationId(args.revokeOperationId);
    if (!operation || operation.clerkInvitationId !== args.previousClerkInvitationId) {
      throw new ConvexError("取り消し操作が見つかりません");
    }
    if (operation.status === "started") {
      const now = Date.now();
      await deps.openEmailJobs.cancelOpen(operation.clerkInvitationId, now);
      await insertInvitationAudit(deps, {
        action: "system_admin_service_invitation_revoked",
        actorUserId: operation.actorUserId,
        clerkInvitationId: operation.clerkInvitationId,
        email: operation.email,
        reason: operation.reason,
      });
      await deps.revocationOperations.markCompleted(operation.operationId, now);
    }
  }
  await insertInvitationAudit(deps, {
    action: "system_admin_service_invitation_resent",
    actorUserId: actor.user.docId,
    clerkInvitationId: args.clerkInvitationId,
    email,
    reason,
  });
  return null;
}

/**
 * Clerkへ取り消しを出す前に、回復用の操作記録を開始し、同じmutationで未送信の送信ジョブを止める。
 * 同じ招待では既存の操作を使う。Clerkの取り消しや確定が失敗しても、招待URLは送られない。
 */
export async function beginServiceInvitationRevokeOperation(
  deps: ServiceInvitationCommitDeps,
  args: {
    tokenIdentifier: string;
    operationId: string;
    clerkInvitationId: string;
    email: string;
    reason: string;
  },
): Promise<ServiceInvitationRevocationOperation> {
  const actor = await requireSystemAdminActor(deps, args.tokenIdentifier);
  const reason = requireNormalizedReason(args.reason);
  const email = resolveEmailOrThrow(args.email);
  const now = Date.now();
  await deps.openEmailJobs.cancelOpen(args.clerkInvitationId, now);
  const existing = await deps.revocationOperations.findLatestRevocation(args.clerkInvitationId);
  if (existing) return existing;
  return await deps.revocationOperations.insertStarted({
    operationId: args.operationId,
    clerkInvitationId: args.clerkInvitationId,
    email,
    actorUserId: actor.user.docId,
    reason,
    now,
  });
}

/** 開始済みの取り消し操作を確定する。ジョブ停止・監査挿入・操作完了は同じmutationで行う。 */
export async function finalizeServiceInvitationRevokeOperation(
  deps: ServiceInvitationCommitDeps,
  args: { tokenIdentifier: string; operationId: string },
): Promise<null> {
  await requireSystemAdminActor(deps, args.tokenIdentifier);
  const operation = await deps.revocationOperations.findByOperationId(args.operationId);
  if (!operation || operation.type !== SERVICE_INVITATION_REVOCATION_OPERATION_TYPE)
    throw new ConvexError("取り消し操作が見つかりません");
  if (operation.status === "completed") return null;
  const now = Date.now();
  await deps.openEmailJobs.cancelOpen(operation.clerkInvitationId, now);
  await insertInvitationAudit(deps, {
    action: "system_admin_service_invitation_revoked",
    actorUserId: operation.actorUserId,
    clerkInvitationId: operation.clerkInvitationId,
    email: operation.email,
    reason: operation.reason,
  });
  await deps.revocationOperations.markCompleted(operation.operationId, now);
  return null;
}

/**
 * 再送の確定後に、招待が取り消されていたと分かったとき、今作った未送信の送信ジョブを終了させる
 * （取り消しの処理が、再送より先に未送信ジョブを止めていた場合の取りこぼしを閉じる）。監査は残さない。
 */
export async function cancelServiceInvitationEmailJobs(
  deps: Pick<ServiceInvitationCommitDeps, "admins" | "users" | "openEmailJobs">,
  args: { tokenIdentifier: string; clerkInvitationId: string },
): Promise<null> {
  await requireSystemAdminActor(deps, args.tokenIdentifier);
  await deps.openEmailJobs.cancelOpen(args.clerkInvitationId, Date.now());
  return null;
}

/**
 * Clerkの招待に付いた token から、対応する pending の groupInvitations を探す。
 * 取り消しを既存のグループ招待取り消し（groupInvitationsも閉じる）へ回すために使う。
 */
export async function findPendingGroupInvitationForClerkInvitation(
  deps: Pick<ServiceInvitationLookupDeps, "admins" | "users" | "invitations">,
  args: { tokenIdentifier: string; groupInvitationToken: string; clerkInvitationId: string },
): Promise<{ groupId: string; invitationId: string } | null> {
  await requireSystemAdminActor(deps, args.tokenIdentifier);
  const invitation = await deps.invitations.findByToken(args.groupInvitationToken);
  if (
    !invitation ||
    invitation.status !== "pending" ||
    invitation.clerkInvitationId !== args.clerkInvitationId
  ) {
    return null;
  }
  return { groupId: invitation.groupId, invitationId: invitation.id };
}

export type ServiceInvitationListEnrichment = {
  groupNames: Array<{ groupId: string; name: string }>;
  emailStatuses: Array<{
    clerkInvitationId: string;
    status: TransactionalEmailJobStatus;
    errorCode?: string;
    updatedAt: number;
  }>;
};

/**
 * 一覧に出すグループ名と、招待メールの送信状況（送信ジョブ）をまとめて引き、一覧の実行を監査ログに残す。
 * 招待メールアドレスや検索語の平文は監査に書かず、検索語のハッシュと件数だけを記録する。
 * 監査を書けなければ enrichment ごと失敗させる（1つのmutationで呼ぶこと）。
 */
export async function enrichServiceInvitationList(
  deps: ServiceInvitationListEnrichDeps,
  args: {
    tokenIdentifier: string;
    clerkInvitationIds: string[];
    groupIds: string[];
    queryHash: string;
    resultCount: number;
  },
): Promise<ServiceInvitationListEnrichment> {
  const { user } = await requireSystemAdminActor(deps, args.tokenIdentifier);
  const groupNames: ServiceInvitationListEnrichment["groupNames"] = [];
  for (const groupId of new Set(args.groupIds)) {
    const name = await deps.groupNames.findName(groupId);
    if (name !== null) groupNames.push({ groupId, name });
  }
  const emailStatuses: ServiceInvitationListEnrichment["emailStatuses"] = [];
  for (const clerkInvitationId of new Set(args.clerkInvitationIds)) {
    const latest = await deps.emailStatuses.findLatest(clerkInvitationId);
    if (latest) emailStatuses.push({ clerkInvitationId, ...latest });
  }
  await deps.auditLogs.insert({
    action: "system_admin_service_invitation_searched",
    actorType: "system_admin",
    actorUserId: user.docId,
    targetKind: "invitation",
    queryHash: args.queryHash,
    resultCount: args.resultCount,
    createdAt: Date.now(),
  });
  return { groupNames, emailStatuses };
}
