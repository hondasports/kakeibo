import {
  CLERK_INVITATION_EXPIRES_IN_DAYS,
  CLERK_INVITATION_STATUSES,
  type ClerkInvitationStatus,
} from "../groups/clerkInvitations";

export {
  MAX_INVITATION_EMAIL_JOBS,
  invitationEmailJobKey,
  invitationEmailJobKeyPrefix,
} from "../email/invitationJobs";

/**
 * 管理者画面から送るシステム招待のドメイン規則。
 * 招待の状態の正本はClerk。Convexには台帳を持たず、ここは判定・文言・キーの規則だけを置く。
 */
export const SERVICE_INVITATION_EXPIRES_IN_DAYS = CLERK_INVITATION_EXPIRES_IN_DAYS;
/** 管理者が作った招待に付ける publicMetadata.source の値。 */
export const SERVICE_INVITATION_SOURCE = "system_admin";

export const SERVICE_INVITATION_STATUSES = CLERK_INVITATION_STATUSES;
export type ServiceInvitationStatus = ClerkInvitationStatus;

/** Clerk取消とConvex確定の間を回復する操作記録の種別。現状はrevokeだけ。 */
export const SERVICE_INVITATION_REVOCATION_OPERATION_TYPE = "revoke" as const;
/** 取消操作記録の状態遷移。started後にcompletedへ確定する。 */
export const SERVICE_INVITATION_REVOCATION_OPERATION_STATUSES = ["started", "completed"] as const;
export type ServiceInvitationRevocationOperationStatus =
  (typeof SERVICE_INVITATION_REVOCATION_OPERATION_STATUSES)[number];

export function isServiceInvitationStatus(value: unknown): value is ServiceInvitationStatus {
  return (SERVICE_INVITATION_STATUSES as readonly unknown[]).includes(value);
}

/** 招待元の種別。API validatorとドメイン判定で同じ集合を使う。 */
export const SERVICE_INVITATION_ORIGIN_KINDS = ["system_admin", "group", "unknown"] as const;

/**
 * 招待元。管理者=publicMetadata.source、グループ=publicMetadata.groupId、
 * どちらも無ければ Clerk Dashboard など管理者画面以外で作られた招待（unknown）。
 */
export type ServiceInvitationOrigin =
  | { kind: "system_admin" }
  | { kind: "group"; groupId: string; token: string | null }
  | { kind: "unknown" };

export function classifyInvitationOrigin(
  publicMetadata: Record<string, unknown> | null | undefined,
): ServiceInvitationOrigin {
  if (publicMetadata && typeof publicMetadata.groupId === "string" && publicMetadata.groupId) {
    return {
      kind: "group",
      groupId: publicMetadata.groupId,
      token: typeof publicMetadata.token === "string" ? publicMetadata.token : null,
    };
  }
  if (publicMetadata?.source === SERVICE_INVITATION_SOURCE) return { kind: "system_admin" };
  return { kind: "unknown" };
}

/** 再送できる招待か。pending だけで、グループ由来は対象外（グループ招待の送信は別の経路）。 */
export function canResendInvitation(
  status: ServiceInvitationStatus,
  origin: ServiceInvitationOrigin,
): boolean {
  return status === "pending" && origin.kind !== "group";
}

export function canRevokeInvitation(status: ServiceInvitationStatus): boolean {
  return status === "pending";
}

/** 再送の送信ジョブに付ける nonce。キーを一意にするためだけの値で、並び順に意味は持たせない。 */
export function buildResendNonce(now: number, uuid: string): string {
  return `${String(Math.trunc(now)).padStart(15, "0")}-${uuid}`;
}

export const SERVICE_INVITATION_ERRORS = {
  suppressed:
    "このメールアドレスには配信できません（過去の配信失敗・苦情による配信停止中のため）。別のアドレスを指定してください",
  emailDisabled:
    "招待メールの送信が通知設定で停止されているため、招待を送れません。通知設定で有効にしてから送ってください",
  alreadyRegistered: "このメールアドレスはすでに登録されています",
  alreadyInvited:
    "このメールアドレスにはすでに保留中の招待があります。一覧から再送または取り消しをしてください",
  createFailed: "招待を作成できませんでした。時間をおいてもう一度お試しください",
  notFound: "招待が見つかりません。一覧を更新してください",
  notPending: "保留中の招待だけを操作できます。一覧を更新してください",
  groupResendUnsupported: "グループからの招待はここから再送できません",
  revokeFailed: "Clerk招待の取消に失敗しました。状態は保留中のままです",
  resendFailed: "招待メールを再送できませんでした。時間をおいてもう一度お試しください",
  missingUrl: "招待URLを取得できなかったため、招待を作成しませんでした",
  resendLimitReached:
    "この招待の再送回数が上限に達しました。招待を取り消して、あらためて招待してください",
  revokedDuringResend: "招待は取り消されています。一覧を更新してください",
  enqueueFailed:
    "招待メールの送信準備に失敗したため、招待を作成しませんでした。時間をおいてもう一度お試しください",
  recreateFailed: "招待は取り消されました。招待の送信からやり直してください",
  rollbackFailed:
    "招待メールの送信準備に失敗し、作成した招待の取り消しにも失敗しました。一覧に保留中として残っている可能性があります。一覧で確認して取り消してください",
  revokeAuditFailed: "取り消しは完了しましたが、監査の記録に失敗しました",
} as const;

type ClerkErrorShape = {
  errors?: Array<{ code?: unknown; message?: unknown; longMessage?: unknown }>;
};

function clerkErrorEntries(error: unknown) {
  const errors = (error as ClerkErrorShape | null)?.errors;
  return Array.isArray(errors) ? errors : [];
}

/**
 * Clerkの createInvitation が返したエラーを、利用者向けの日本語へ変換する。
 * 既知の「登録済み」「招待済み」以外は固定の文言にし、Clerkの生メッセージは画面へ出さない。
 */
export function describeClerkCreateInvitationError(error: unknown): string {
  const entries = clerkErrorEntries(error);
  const codes = entries.map((entry) => (typeof entry.code === "string" ? entry.code : ""));
  if (codes.includes("form_identifier_exists")) return SERVICE_INVITATION_ERRORS.alreadyRegistered;
  const text = entries
    .flatMap((entry) => [entry.message, entry.longMessage])
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .toLowerCase();
  if (codes.includes("duplicate_record") || /already.*invit|invit.*already/.test(text)) {
    return SERVICE_INVITATION_ERRORS.alreadyInvited;
  }
  return SERVICE_INVITATION_ERRORS.createFailed;
}
