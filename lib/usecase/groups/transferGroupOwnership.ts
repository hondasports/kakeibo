/**
 * オーナー権限譲渡ユースケース（オーナーのみ。権限確認は presentation 層で解決済み）。
 * 最後の owner 不在を避けるため、先に譲渡先を owner に昇格してから譲渡元を member に降格する。
 */
import { ConvexError } from "convex/values";
import { getGroupAdminErrorMessage, validateNotSelfOperator } from "../../domain/groups/admin";
import { formatGroupRoleLabel } from "../../domain/groups/role";
import { GROUP_ADMIN_ERROR_MESSAGES } from "./groupAdminErrors";
import type { UsecaseGroupContext } from "../context";
import { assertOwnedGroupLimit } from "./assertOwnedGroupLimit";
import type { GroupMutationDeps } from "./deps";

type OwnershipTransferDeps = Pick<
  GroupMutationDeps,
  "groups" | "memberships" | "users" | "auditLog" | "emailQueue" | "accountDeletion"
>;

type OwnershipTransferContext = UsecaseGroupContext & { membershipId: string };

/** 譲渡操作の対象グループと対象メンバーを検証して返す。 */
async function validateOwnershipTransferTarget(
  ctx: OwnershipTransferContext,
  deps: OwnershipTransferDeps,
  targetUserId: string,
) {
  const selfCheck = validateNotSelfOperator(ctx.userId, targetUserId);
  if (!selfCheck.success) {
    throw new ConvexError(getGroupAdminErrorMessage(selfCheck.error));
  }

  const group = await deps.groups.get(ctx.groupId);
  if (group === null) {
    throw new ConvexError("グループが見つかりません");
  }

  const targetMembership = await deps.memberships.findByGroupAndUser(ctx.groupId, targetUserId);
  if (targetMembership === null) {
    throw new ConvexError("指定されたメンバーが見つかりません");
  }
  if (targetMembership.role !== "member") {
    throw new ConvexError(GROUP_ADMIN_ERROR_MESSAGES.TRANSFER_TARGET_MUST_BE_MEMBER);
  }

  // 譲渡先は新たにこのグループの owner になるため、退会処理中でないことと保持数上限を確認する。
  await deps.accountDeletion.assertNotInProgress(targetUserId);
  await assertOwnedGroupLimit(deps, targetUserId, { subject: "target" });
  return { group, targetMembership };
}

/** ユーザー表示名として displayName、email、ユーザーIDの順に使える値を返す。 */
function resolveUserLabel(
  user: { displayName?: string; email?: string } | null | undefined,
  fallback: string,
): string {
  return user?.displayName?.trim() || user?.email?.trim() || fallback;
}

/** 譲渡元と譲渡先のユーザー情報を読み込み、監査・通知用の表示名を解決する。 */
async function resolveOwnershipTransferParticipants(
  deps: OwnershipTransferDeps,
  actorUserId: string,
  targetUserId: string,
) {
  const actorUser = await deps.users.findByUserId(actorUserId);
  const targetUser = await deps.users.findByUserId(targetUserId);
  return {
    actorUser,
    targetUser,
    actorLabel: resolveUserLabel(actorUser, actorUserId),
    targetLabel: resolveUserLabel(targetUser, targetUserId),
  };
}

/** owner不在を避ける順序で、譲渡先を昇格してから譲渡元を降格する。 */
async function applyOwnershipTransferRoles(
  deps: OwnershipTransferDeps,
  actorMembershipId: string,
  targetMembershipId: string,
  now: number,
): Promise<void> {
  await deps.memberships.patch(targetMembershipId, {
    role: "owner",
    updatedAt: now,
  });
  await deps.memberships.patch(actorMembershipId, {
    role: "member",
    updatedAt: now,
  });
}

/** オーナー権限譲渡の監査ログを記録する。 */
async function recordOwnershipTransferAudit(args: {
  deps: OwnershipTransferDeps;
  ctx: OwnershipTransferContext;
  targetUserId: string;
  actorLabel: string;
  targetLabel: string;
}): Promise<void> {
  const { deps, ctx, targetUserId, actorLabel, targetLabel } = args;
  await deps.auditLog.record({
    groupId: ctx.groupId,
    actorUserId: ctx.userId,
    action: "owner_transferred",
    targetKind: "member",
    targetId: targetUserId,
    targetLabel,
    beforeValue: `オーナー: ${actorLabel}`,
    afterValue: `オーナー: ${targetLabel}（${actorLabel} → ${formatGroupRoleLabel("member")}）`,
  });
}

/** 新旧オーナーへ権限譲渡の通知メールを積む。 */
async function enqueueOwnershipTransferEmails(args: {
  deps: OwnershipTransferDeps;
  groupName: string;
  actorUser: { email?: string } | null | undefined;
  targetUser: { email?: string } | null | undefined;
  newOwnerDisplayName: string;
}): Promise<void> {
  const { deps, groupName, actorUser, targetUser, newOwnerDisplayName } = args;
  await Promise.all([
    deps.emailQueue.ownershipReceived({
      groupName,
      recipientEmail: targetUser?.email,
    }),
    deps.emailQueue.ownershipTransferred({
      groupName,
      newOwnerDisplayName,
      recipientEmail: actorUser?.email,
    }),
  ]);
}

export async function transferGroupOwnership(
  ctx: OwnershipTransferContext,
  deps: OwnershipTransferDeps,
  args: { targetUserId: string },
): Promise<void> {
  const { group, targetMembership } = await validateOwnershipTransferTarget(
    ctx,
    deps,
    args.targetUserId,
  );
  const { actorUser, targetUser, actorLabel, targetLabel } =
    await resolveOwnershipTransferParticipants(deps, ctx.userId, args.targetUserId);

  await applyOwnershipTransferRoles(deps, ctx.membershipId, targetMembership.id, Date.now());
  await recordOwnershipTransferAudit({
    deps,
    ctx,
    targetUserId: args.targetUserId,
    actorLabel,
    targetLabel,
  });
  await enqueueOwnershipTransferEmails({
    deps,
    groupName: group.name,
    actorUser,
    targetUser,
    newOwnerDisplayName: targetLabel,
  });
}
