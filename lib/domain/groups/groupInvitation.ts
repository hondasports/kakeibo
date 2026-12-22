import { CLERK_INVITATION_STATUSES, type ClerkInvitationStatus } from "./clerkInvitations";

/**
 * groupInvitations のドメイン型。
 * Convex の generated 型には依存せず、ID は string として扱う。
 */
export const GROUP_INVITATION_STATUSES = CLERK_INVITATION_STATUSES;
export type GroupInvitationStatus = ClerkInvitationStatus;

/**
 * 1 グループが同時に持てる pending 招待の上限。
 * 家族・世帯向けアプリで一度に未承諾のまま招待する人数としては十分に大きく、
 * 認証済みユーザーによる Clerk 招待メールの大量送信と groupInvitations の無制限増加を防ぐ。
 */
export const MAX_PENDING_GROUP_INVITATIONS = 20;

/**
 * 1 ユーザーが owner として保持できるグループ数の上限。
 * 複数グループ所属（家族・実家・共同生活など）は想定するが、無制限のグループ作成は防ぐ。
 */
export const MAX_OWNED_GROUPS_PER_USER = 10;

/** グループ招待の有効期限（作成から7日）。招待メールの案内文「有効期限は7日間です」に対応する。 */
export const GROUP_INVITATION_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

/** 招待の有効期限切れの利用者向けエラー。 */
export const GROUP_INVITATION_EXPIRED_ERROR =
  "招待の有効期限が切れています。招待者に再送を依頼してください";

/**
 * 招待が期限切れか。createdAt から GROUP_INVITATION_EXPIRY_MS 経過で期限切れとし、
 * ちょうど7日の境界は期限切れ側とする（案内文と素直に一致させるため）。
 */
export function isGroupInvitationExpired(invite: { createdAt: number }, now: number): boolean {
  return now >= invite.createdAt + GROUP_INVITATION_EXPIRY_MS;
}

/** グループ招待の宛先が配信停止中のときの利用者向けエラー。停止理由は一般ユーザーに返さない。 */
export const GROUP_INVITATION_EMAIL_SUPPRESSED_ERROR =
  "このメールアドレスには招待メールを送れません。別のアドレスを指定してください";

/** groupInvitations ドキュメントのフィールド（書き込み用。id は採番前のため含まない）。 */
export type GroupInvitationFields = {
  groupId: string;
  email: string;
  token: string;
  status: GroupInvitationStatus;
  invitedByUserId: string;
  clerkInvitationId?: string;
  deliveryPending?: boolean;
  acceptedByUserId?: string;
  acceptedAt?: number;
  createdAt: number;
  updatedAt: number;
};

/** 永続化済みの groupInvitations レコード。読み取り結果では id が必須。 */
export type GroupInvitationRecord = GroupInvitationFields & { id: string };

/**
 * 招待の stale 分類。
 * - "stale": 再招待・再送前に revoke 対象
 * - "keep": 現行を維持
 * - "check_membership": acceptedByUserId のグループ membership 不存在なら stale
 */
type StaleInvitationAssessment = "stale" | "keep" | "check_membership";

/** 招待が stale かを分類する。membership 参照が必要な場合のみ check_membership を返す。 */
export function assessGroupInvitationStaleness(invitation: {
  status: GroupInvitationStatus;
  acceptedByUserId?: string;
}): StaleInvitationAssessment {
  if (invitation.status === "pending") return "stale";
  if (invitation.status !== "accepted") return "keep";
  if (!invitation.acceptedByUserId) return "stale";
  return "check_membership";
}

export type InvitationRecipient = {
  token: string;
  acceptedUserId: string;
  acceptedEmails: string[];
};

export type InvitationAcceptanceConsent = {
  switchActiveGroup?: boolean;
  expectedActiveGroupId?: string;
};

export type GroupInvitationPreview = {
  groupId: string;
  groupName: string;
  activeGroupId: string | null;
  activeGroupName: string | null;
  isExistingMember: boolean;
  /** 招待者の表示名。宛先メールとの照合を通った呼び出し元にのみ返す */
  invitedByName: string | null;
  /** 招待の宛先メールアドレス。宛先メールとの照合を通った呼び出し元にのみ返す */
  recipientEmail: string;
};
