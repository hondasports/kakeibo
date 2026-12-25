import { ConvexError } from "convex/values";
import { MAX_GROUP_OWNERS } from "../../domain/groups/role";
import { MAX_ACTIVE_SYSTEM_ADMINS } from "../../domain/systemAdmin/systemAdminStore";
import type { SystemAdminNotificationRecipientDeps } from "./deps";

/** グループownerとactive system adminを重複なく通知先へ集める。 */
export async function collectSystemAdminGroupNotificationRecipients(
  deps: SystemAdminNotificationRecipientDeps,
  groupId: string,
  initialUserIds: readonly string[] = [],
): Promise<Set<string>> {
  const recipients = new Set<string>(initialUserIds);
  const owners = await deps.memberships.listByGroupAndRole(groupId, "owner", MAX_GROUP_OWNERS + 1);
  if (owners.length > MAX_GROUP_OWNERS) throw new ConvexError("owner数が上限を超えています");
  for (const owner of owners) {
    const user = await deps.users.findByUserId(owner.userId);
    if (user) recipients.add(user.docId);
  }
  const admins = await deps.admins.takeByStatus("active", MAX_ACTIVE_SYSTEM_ADMINS + 1);
  if (admins.length > MAX_ACTIVE_SYSTEM_ADMINS)
    throw new ConvexError("active system admin数が上限を超えています");
  for (const admin of admins) recipients.add(admin.userId);
  return recipients;
}
