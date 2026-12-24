/**
 * メンバー除外ユースケース（オーナーのみ。権限確認は presentation 層で解決済み）。
 * 自己操作禁止・オーナー除外禁止を検証し、除外後の activeGroupId 繰り越し・
 * 招待掃除・監査ログ・通知まで一貫して行う。
 */
import { ConvexError } from "convex/values";
import { getGroupAdminErrorMessage, validateNotSelfOperator } from "../../domain/groups/admin";
import { isGroupDeleted } from "../../domain/groups/lifecycle";
import { validateRemovableGroupMemberRole } from "../../domain/groups/admin";
import { resolveUserDisplayLabel } from "../../domain/users/displayName";
import type { UsecaseGroupContext } from "../context";
import type { GroupMutationDeps } from "./deps";

type RemoveMemberDeps = Pick<
  GroupMutationDeps,
  "groups" | "memberships" | "users" | "invitationCleanup" | "auditLog" | "emailQueue"
>;

type TargetUser = Awaited<ReturnType<RemoveMemberDeps["users"]["findByUserId"]>>;

/** 除外できる対象membershipとグループを検証して読み込む。 */
async function loadRemovableMembership(
  ctx: UsecaseGroupContext,
  deps: RemoveMemberDeps,
  args: { targetUserId: string },
) {
  const selfCheck = validateNotSelfOperator(ctx.userId, args.targetUserId);
  if (!selfCheck.success) {
    throw new ConvexError(getGroupAdminErrorMessage(selfCheck.error));
  }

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

  const roleCheck = validateRemovableGroupMemberRole(targetMembership.role);
  if (!roleCheck.success) {
    throw new ConvexError(getGroupAdminErrorMessage(roleCheck.error));
  }
  return { group, targetMembership };
}

/** 除外後に残っている有効な所属グループを返す。 */
async function findNextActiveGroupId(
  deps: RemoveMemberDeps,
  targetUserId: string,
  removedGroupId: string,
) {
  const remainingMemberships = await deps.memberships.listByUser(targetUserId);
  for (const membership of remainingMemberships) {
    if (membership.groupId === removedGroupId) {
      continue;
    }
    const candidate = await deps.groups.get(membership.groupId);
    // 削除中・削除済みグループは active 候補にしない
    if (candidate !== null && !isGroupDeleted(candidate)) {
      return membership.groupId;
    }
  }
  return undefined;
}

/** 除外されたユーザーのactiveグループと招待を整理する。 */
async function cleanupRemovedUserGroupState({
  ctx,
  deps,
  targetUser,
  targetUserId,
}: {
  ctx: UsecaseGroupContext;
  deps: RemoveMemberDeps;
  targetUser: NonNullable<TargetUser>;
  targetUserId: string;
}) {
  // 除外元グループが active だった場合のみ付け替える。他グループを active にしている
  // 対象ユーザーの設定を、別グループのオーナー操作で書き換えさせない。
  if (targetUser.activeGroupId === ctx.groupId) {
    const nextActiveGroupId = await findNextActiveGroupId(deps, targetUserId, ctx.groupId);
    await deps.users.setActiveGroup(targetUser.docId, nextActiveGroupId, Date.now());
  }
  if (targetUser.email) {
    await deps.invitationCleanup.revokeForEmail(ctx.groupId, targetUser.email);
  }
}

/** 除外結果を監査ログと通知メールへ記録する。 */
async function recordMemberRemoval({
  ctx,
  deps,
  groupName,
  targetLabel,
  targetUser,
  targetUserId,
}: {
  ctx: UsecaseGroupContext;
  deps: RemoveMemberDeps;
  groupName: string;
  targetLabel: string;
  targetUser: TargetUser;
  targetUserId: string;
}) {
  await deps.auditLog.record({
    groupId: ctx.groupId,
    actorUserId: ctx.userId,
    action: "member_removed",
    targetKind: "member",
    targetId: targetUserId,
    targetLabel,
  });

  await deps.emailQueue.membershipRemoved({
    groupName,
    recipientEmail: targetUser?.email,
  });
}

/** メンバーを除外し、ユーザーの所属状態・監査・通知を更新する。 */
export async function removeMember(
  ctx: UsecaseGroupContext,
  deps: RemoveMemberDeps,
  args: { targetUserId: string },
): Promise<void> {
  const { group, targetMembership } = await loadRemovableMembership(ctx, deps, args);
  const targetUser = await deps.users.findByUserId(args.targetUserId);
  const targetLabel = resolveUserDisplayLabel(targetUser, args.targetUserId);

  await deps.memberships.delete(targetMembership.id);
  if (targetUser !== null) {
    await cleanupRemovedUserGroupState({
      ctx,
      deps,
      targetUser,
      targetUserId: args.targetUserId,
    });
  }
  await recordMemberRemoval({
    ctx,
    deps,
    groupName: group.name,
    targetLabel,
    targetUser,
    targetUserId: args.targetUserId,
  });
}
