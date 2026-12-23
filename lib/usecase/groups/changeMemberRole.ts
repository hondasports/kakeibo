/**
 * メンバーロール変更ユースケース（オーナーのみ。権限確認は presentation 層で解決済み）。
 * 最後のオーナー降格を防ぐ保護を含む。
 */
import { ConvexError } from "convex/values";
import { getGroupAdminErrorMessage, validateNotSelfOperator } from "../../domain/groups/admin";
import { formatGroupRoleLabel, type GroupRole } from "../../domain/groups/role";
import type { UsecaseGroupContext } from "../context";
import { assertOwnedGroupLimit } from "./assertOwnedGroupLimit";
import type { GroupMutationDeps } from "./deps";

type ChangeMemberRoleDeps = Pick<
  GroupMutationDeps,
  | "groups"
  | "memberships"
  | "users"
  | "auditLog"
  | "emailQueue"
  | "ownerTransition"
  | "accountDeletion"
>;

/** ロール変更対象のグループとmembershipを検証して返す。 */
async function requireRoleChangeTarget(
  deps: Pick<ChangeMemberRoleDeps, "groups" | "memberships">,
  ctx: UsecaseGroupContext,
  args: { targetUserId: string; newRole: GroupRole },
) {
  const group = await deps.groups.get(ctx.groupId);
  if (group === null) {
    throw new ConvexError("グループが見つかりません");
  }

  const targetMembership = await deps.memberships.findByGroupAndUser(
    ctx.groupId,
    args.targetUserId,
  );

  if (targetMembership === null) {
    throw new ConvexError("指定されたメンバーが見つかりません");
  }

  if (targetMembership.role === args.newRole) {
    throw new ConvexError("すでに同じロールです");
  }

  return { group, targetMembership };
}

/** 最終owner降格の防止と、昇格時のowner保持数上限を確認する。 */
async function assertRoleChangeProtections(
  deps: Pick<
    ChangeMemberRoleDeps,
    "memberships" | "ownerTransition" | "groups" | "users" | "accountDeletion"
  >,
  ctx: UsecaseGroupContext,
  targetMembership: { id: string; role: GroupRole },
  args: { targetUserId: string; newRole: GroupRole },
) {
  if (targetMembership.role === "owner" && args.newRole === "member") {
    await deps.ownerTransition.assertAnotherOwnerRemains(ctx.groupId, targetMembership.id);
  }

  // 新たに owner を増やす昇格のみ、退会処理中の対象を拒否し、owner 保持数上限を確認する。
  if (args.newRole === "owner" && targetMembership.role !== "owner") {
    await deps.accountDeletion.assertNotInProgress(args.targetUserId);
    await assertOwnedGroupLimit(deps, args.targetUserId, { subject: "target" });
  }
}

/** 監査用の操作対象ラベルを表示名・メール・IDの優先順で解決する。 */
function resolveTargetMemberLabel(
  targetUser: { displayName?: string | null; email?: string | null } | null,
  targetUserId: string,
) {
  return targetUser?.displayName?.trim() || targetUser?.email?.trim() || targetUserId;
}

export async function changeMemberRole(
  ctx: UsecaseGroupContext,
  deps: ChangeMemberRoleDeps,
  args: { targetUserId: string; newRole: GroupRole },
): Promise<void> {
  const selfCheck = validateNotSelfOperator(ctx.userId, args.targetUserId);
  if (!selfCheck.success) {
    throw new ConvexError(getGroupAdminErrorMessage(selfCheck.error));
  }

  const { group, targetMembership } = await requireRoleChangeTarget(deps, ctx, args);
  const currentRole = targetMembership.role;
  await assertRoleChangeProtections(deps, ctx, targetMembership, args);

  const now = Date.now();
  await deps.memberships.patch(targetMembership.id, {
    role: args.newRole,
    updatedAt: now,
  });

  const targetUser = await deps.users.findByUserId(args.targetUserId);

  await deps.auditLog.record({
    groupId: ctx.groupId,
    actorUserId: ctx.userId,
    action: "member_role_changed",
    targetKind: "member",
    targetId: args.targetUserId,
    targetLabel: resolveTargetMemberLabel(targetUser, args.targetUserId),
    beforeValue: formatGroupRoleLabel(currentRole),
    afterValue: formatGroupRoleLabel(args.newRole),
  });

  await deps.emailQueue.roleChanged({
    groupName: group.name,
    previousRole: currentRole,
    newRole: args.newRole,
    recipientEmail: targetUser?.email,
  });
}
