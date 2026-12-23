import type { GroupRole } from "./role";

type GroupAdminErrorKey =
  | "owner_only"
  | "not_active_group"
  | "self_operation_forbidden"
  | "owner_member_not_removable";

/** グループ管理系エラーメッセージの正本。 */
export const GROUP_ADMIN_ERROR_MESSAGES = {
  OWNER_ONLY: "グループオーナーのみ実行できます",
  NOT_ACTIVE_GROUP: "現在選択中のグループでのみ実行できます",
  SELF_OPERATION_FORBIDDEN: "自分自身に対してこの操作はできません",
  OWNER_MEMBER_NOT_REMOVABLE: "オーナーはグループから外せません",
  LAST_OWNER_PROTECTED: "最後のオーナーは変更できません",
  TRANSFER_TARGET_MUST_BE_MEMBER: "譲渡先はメンバーロールのユーザーに限定されます",
  GROUP_DELETED: "削除済みのグループにはアクセスできません",
  GROUP_DELETING: "このグループは削除処理中です",
  GROUP_ALREADY_DELETED: "このグループはすでに削除されています",
  GROUP_NAME_MISMATCH: "入力されたグループ名が一致しません",
} as const;

const groupAdminErrorMessageKeys: Record<
  GroupAdminErrorKey,
  keyof typeof GROUP_ADMIN_ERROR_MESSAGES
> = {
  owner_only: "OWNER_ONLY",
  not_active_group: "NOT_ACTIVE_GROUP",
  self_operation_forbidden: "SELF_OPERATION_FORBIDDEN",
  owner_member_not_removable: "OWNER_MEMBER_NOT_REMOVABLE",
};

/** グループ admin ガードエラーをユーザー向けメッセージに変換する */
export function getGroupAdminErrorMessage(error: GroupAdminErrorKey): string {
  return GROUP_ADMIN_ERROR_MESSAGES[groupAdminErrorMessageKeys[error]];
}

export function validateGroupOwnerRole(
  role: GroupRole,
): { success: true } | { success: false; error: GroupAdminErrorKey } {
  if (role !== "owner") {
    return { success: false, error: "owner_only" };
  }
  return { success: true };
}

export function validateActiveGroupScope(
  activeGroupId: string,
  targetGroupId: string,
): { success: true } | { success: false; error: GroupAdminErrorKey } {
  if (activeGroupId !== targetGroupId) {
    return { success: false, error: "not_active_group" };
  }
  return { success: true };
}

export function validateNotSelfOperator(
  actorUserId: string,
  targetUserId: string,
): { success: true } | { success: false; error: GroupAdminErrorKey } {
  if (actorUserId === targetUserId) {
    return { success: false, error: "self_operation_forbidden" };
  }
  return { success: true };
}

export function validateRemovableGroupMemberRole(
  role: GroupRole,
): { success: true } | { success: false; error: GroupAdminErrorKey } {
  if (role === "owner") {
    return { success: false, error: "owner_member_not_removable" };
  }
  return { success: true };
}
