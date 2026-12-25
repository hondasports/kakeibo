import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { createGroupMembershipReadRepository } from "../../lib/convex/groups/convexGroupMembershipRepository";
import {
  GROUP_ADMIN_ERROR_MESSAGES,
  getGroupAdminErrorMessage,
  validateGroupOwnerRole,
} from "../../lib/domain/groups/admin";
import type { GroupRole } from "../../lib/domain/groups/role";

export const GROUP_ADMIN_ERRORS = GROUP_ADMIN_ERROR_MESSAGES;

export function assertGroupOwnerRole(role: GroupRole): void {
  const result = validateGroupOwnerRole(role);
  if (!result.success) {
    throw new ConvexError(getGroupAdminErrorMessage(result.error));
  }
}

export async function assertAnotherGroupOwnerRemains(
  ctx: Pick<QueryCtx, "db">,
  groupId: Id<"groups">,
  demotedMembershipId: Id<"groupMembers">,
): Promise<void> {
  const owners = await createGroupMembershipReadRepository(ctx).listByGroupAndRole(
    groupId,
    "owner",
    2,
  );

  if (!owners.some((owner) => owner.id !== demotedMembershipId)) {
    throw new ConvexError(GROUP_ADMIN_ERRORS.LAST_OWNER_PROTECTED);
  }
}
