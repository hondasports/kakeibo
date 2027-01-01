export const GROUP_LIFECYCLE_STATUSES = ["active", "deleting", "deleted", "archived"] as const;
export type GroupLifecycleStatus = (typeof GROUP_LIFECYCLE_STATUSES)[number];

export type GroupWithLifecycleStatus = {
  status?: GroupLifecycleStatus;
};

/** `status` を持たないグループは active として扱う。 */
export function resolveGroupLifecycleStatus(group: GroupWithLifecycleStatus): GroupLifecycleStatus {
  return group.status ?? "active";
}

/** 操作の対象にできるグループか（削除中・削除済み・archived は対象にできない）。 */
export function isGroupOperable(group: GroupWithLifecycleStatus): boolean {
  return resolveGroupLifecycleStatus(group) === "active";
}

export function isGroupDeleted(group: GroupWithLifecycleStatus): boolean {
  return !isGroupOperable(group);
}

type GroupNotDeletedResult = { success: true } | { success: false; error: "group_deleted" };

export function assertGroupNotDeleted(group: GroupWithLifecycleStatus): GroupNotDeletedResult {
  if (isGroupDeleted(group)) {
    return { success: false, error: "group_deleted" };
  }
  return { success: true };
}
