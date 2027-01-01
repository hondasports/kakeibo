import type { GroupDeletionJobStatus } from "../../../../lib/domain/groupDeletion/groupDeletionJob";
import {
  formatGroupRoleLabel,
  type GroupMembershipStatus,
  type GroupRole,
} from "../../../../lib/domain/groups/role";
import type { SystemAdminStatus } from "../../../../lib/domain/systemAdmin/systemAdminStore";

/**
 * /admin 画面で使う内部値の日本語表示ラベル。
 * Chip・フィルタ・詳細画面で同じ訳語を使うための正本。
 * ここにない値は raw 値をそのまま返す（未知の状態を隠さない）。
 */
export const groupStatusLabels: Record<string, string> = {
  active: "有効",
  deleting: "削除中",
  deleted: "削除済み",
  archived: "アーカイブ済み",
};

export const systemAdminStatusLabels = {
  active: "有効",
  revoked: "剥奪済み",
} satisfies Record<SystemAdminStatus, string>;

export const auditResultLabels: Record<string, string> = {
  success: "成功",
  denied: "拒否",
};

/** role の文言はドメインの formatGroupRoleLabel が正本。 */
export const groupRoleLabels = {
  owner: formatGroupRoleLabel("owner"),
  member: formatGroupRoleLabel("member"),
} satisfies Record<GroupRole, string>;

export const membershipStatusLabels = {
  none: "なし",
  ...groupRoleLabels,
} satisfies Record<GroupMembershipStatus, string>;

export const deletionJobStatusLabels = {
  requested: "受付済み",
  running: "実行中",
  retry_wait: "再試行待ち",
  failed: "失敗",
  completed: "完了",
} satisfies Record<GroupDeletionJobStatus, string>;

export const invitationStatusLabels: Record<string, string> = {
  pending: "保留中",
  accepted: "受諾済み",
  expired: "期限切れ",
  revoked: "取消済み",
};

export const invitationOriginLabels: Record<string, string> = {
  system_admin: "管理者",
  group: "グループ",
  unknown: "不明（Dashboard作成）",
};

/** 招待メールの送信ジョブの状況。招待自体の状態とは別に、メールが届いたかを示す。 */
export const emailJobStatusLabels: Record<string, string> = {
  queued: "送信待ち",
  processing: "送信中",
  retrying: "再試行待ち",
  sent: "送信済み",
  delivered: "配達済み",
  bounced: "バウンス",
  complained: "苦情",
  suppressed: "配信停止中",
  failed: "送信失敗",
};

export function displayLabel(labels: Record<string, string>, value: string): string {
  return labels[value] ?? value;
}
