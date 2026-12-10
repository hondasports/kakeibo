/**
 * systemAdminMembershipOperation ユースケース。
 * add/remove/transfer/set_active/clear_active の分岐・監査・通知はベース順序を維持する。
 */
import { ConvexError } from "convex/values";
import {
  getMembershipOperationShapeErrorMessage,
  validateMembershipOperationShape,
  type MembershipOperation,
} from "../../domain/systemAdmin/membershipOperation";
import {
  getNormalizeReasonErrorMessage,
  normalizeSystemAdminReason,
} from "../../domain/systemAdmin/reason";
import type { SystemAdminAuditAction } from "../../domain/systemAdmin/auditLog";
import { parseAppEnvironmentLabel } from "../../domain/systemAdmin/environment";
import type { GroupMembershipStatus } from "../../domain/groups/role";
import { assertAccountDeletionNotInProgress } from "../accountDeletion/classification";
import type { SystemAdminMutationDeps } from "./deps";
import { requireSystemAdminActor } from "./actor";
import { MAX_GROUP_OWNERS } from "../../domain/groups/role";

type Deps = Pick<
  SystemAdminMutationDeps,
  | "admins"
  | "users"
  | "groups"
  | "memberships"
  | "auditLogs"
  | "notifications"
  | "accountDeletionRequests"
>;

type MembershipOperationArgs = {
  tokenIdentifier: string;
  targetUserId: string;
  operation: MembershipOperation;
  sourceGroupId?: string;
  targetGroupId?: string;
  reason: string;
};

async function requireActiveGroup(deps: Pick<Deps, "groups">, groupId: string) {
  const group = await deps.groups.get(groupId);
  if (!group || (group.status !== undefined && group.status !== "active")) {
    throw new ConvexError("active状態のグループだけを指定できます");
  }
  return group;
}

/** メンバーシップ変更通知を対象ユーザーとownerへ重複なく挿入する。 */
async function insertMembershipChangeNotifications(
  deps: Pick<Deps, "memberships" | "users" | "notifications">,
  auditId: string,
  targetUserId: string,
  groupIds: Array<string | undefined>,
  operation: MembershipOperation,
  sourceGroupId: string | undefined,
  targetGroupId: string | undefined,
) {
  const recipients = new Set<string>([targetUserId]);
  for (const groupId of new Set(groupIds.filter((id): id is string => !!id))) {
    const owners = await deps.memberships.listByGroupAndRole(
      groupId,
      "owner",
      MAX_GROUP_OWNERS + 1,
    );
    if (owners.length > MAX_GROUP_OWNERS) {
      throw new ConvexError("1グループあたりのowner数が上限を超えています");
    }
    for (const owner of owners) {
      const user = await deps.users.findByUserId(owner.userId);
      if (user) recipients.add(user.docId);
    }
  }

  const payload = JSON.stringify({
    operation,
    targetUserId,
    sourceGroupId: sourceGroupId ?? null,
    targetGroupId: targetGroupId ?? null,
    environment: parseAppEnvironmentLabel(process.env.APP_DISPLAY_ENV) ?? "unknown",
  });
  for (const recipientUserId of recipients) {
    const dedupeKey = `${auditId}:${recipientUserId}`;
    const existing = await deps.notifications.findByDedupeKey(dedupeKey);
    if (existing) continue;
    await deps.notifications.insert({
      action: "system_admin_membership_changed",
      recipientUserId,
      targetUserId,
      dedupeKey,
      payloadJson: payload,
      createdAt: Date.now(),
    });
  }
}

/** 管理者・理由・操作形状・対象ユーザーの前提を検証する。 */
async function validateMembershipOperationRequest(deps: Deps, args: MembershipOperationArgs) {
  const { user: actor } = await requireSystemAdminActor(deps, args.tokenIdentifier);
  const reasonResult = normalizeSystemAdminReason(args.reason);
  if (!reasonResult.success) {
    throw new ConvexError(getNormalizeReasonErrorMessage(reasonResult.error));
  }
  const shapeResult = validateMembershipOperationShape(
    args.operation,
    args.sourceGroupId,
    args.targetGroupId,
  );
  if (!shapeResult.success) {
    throw new ConvexError(getMembershipOperationShapeErrorMessage(shapeResult.error));
  }

  const targetUser = await deps.users.findByDocId(args.targetUserId);
  if (!targetUser) throw new ConvexError("対象ユーザーが見つかりません");
  if (
    actor.docId === targetUser.docId &&
    (args.operation === "add" || args.operation === "transfer" || args.operation === "set_active")
  ) {
    throw new ConvexError("自分自身の所属追加・移動・activeグループ設定はできません");
  }
  await assertAccountDeletionNotInProgress(
    { requests: deps.accountDeletionRequests },
    targetUser.userId,
  );
  return { actor, targetUser, reason: reasonResult.reason };
}

type ValidatedMembershipOperationRequest = Awaited<
  ReturnType<typeof validateMembershipOperationRequest>
>;
type TargetUser = ValidatedMembershipOperationRequest["targetUser"];

/** 操作対象のグループ・所属・active状態を読み込み、前提を検証する。 */
async function loadMembershipOperationContext(
  deps: Deps,
  args: MembershipOperationArgs,
  targetUser: TargetUser,
) {
  const sourceGroup = args.sourceGroupId
    ? await requireActiveGroup(deps, args.sourceGroupId)
    : undefined;
  const targetGroup = args.targetGroupId
    ? await requireActiveGroup(deps, args.targetGroupId)
    : undefined;
  const sourceMembership = sourceGroup
    ? await deps.memberships.findByGroupAndUser(sourceGroup.id, targetUser.userId)
    : null;
  const targetMembership = targetGroup
    ? await deps.memberships.findByGroupAndUser(targetGroup.id, targetUser.userId)
    : null;
  const clearActiveGroup =
    args.operation === "clear_active" && targetUser.activeGroupId
      ? await deps.groups.get(targetUser.activeGroupId)
      : undefined;
  const clearActiveMembership =
    args.operation === "clear_active" && targetUser.activeGroupId
      ? await deps.memberships.findByGroupAndUser(targetUser.activeGroupId, targetUser.userId)
      : null;
  const currentActiveMembership =
    targetUser.activeGroupId && args.operation !== "clear_active"
      ? await deps.memberships.findByGroupAndUser(targetUser.activeGroupId, targetUser.userId)
      : null;
  if (
    targetUser.activeGroupId &&
    args.operation !== "clear_active" &&
    args.operation !== "set_active" &&
    !currentActiveMembership
  ) {
    throw new ConvexError("activeグループの所属が見つからないため操作できません");
  }
  return {
    sourceGroup,
    targetGroup,
    sourceMembership,
    targetMembership,
    clearActiveGroup,
    clearActiveMembership,
  };
}

type MembershipOperationContext = Awaited<ReturnType<typeof loadMembershipOperationContext>>;

type MembershipOperationOutcome = {
  action: SystemAdminAuditAction;
  beforeActiveGroupId: string | undefined;
  afterActiveGroupId: string | undefined;
  beforeMembershipStatus: GroupMembershipStatus;
  afterMembershipStatus: GroupMembershipStatus;
  notificationGroupIds: Array<string | undefined>;
};

/** グループへの所属追加を実行する。 */
async function executeAddMembership(
  deps: Deps,
  targetUser: TargetUser,
  targetGroup: MembershipOperationContext["targetGroup"],
  targetMembership: MembershipOperationContext["targetMembership"],
  beforeActiveGroupId: string | undefined,
): Promise<MembershipOperationOutcome> {
  if (targetMembership) throw new ConvexError("このユーザーはすでにグループに所属しています");
  await deps.memberships.insert({
    groupId: targetGroup!.id,
    userId: targetUser.userId,
    role: "member",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  return {
    action: "system_admin_membership_added",
    beforeActiveGroupId,
    afterActiveGroupId: beforeActiveGroupId,
    beforeMembershipStatus: "none",
    afterMembershipStatus: "member",
    notificationGroupIds: [targetGroup!.id],
  };
}

/** グループからの所属解除を実行する。 */
async function executeRemoveMembership(
  deps: Deps,
  targetUser: TargetUser,
  sourceGroup: MembershipOperationContext["sourceGroup"],
  sourceMembership: MembershipOperationContext["sourceMembership"],
  beforeActiveGroupId: string | undefined,
): Promise<MembershipOperationOutcome> {
  if (!sourceMembership) throw new ConvexError("指定されたメンバーが見つかりません");
  if (sourceMembership.role === "owner") {
    throw new ConvexError("ownerの所属解除はこの操作ではできません");
  }
  await deps.memberships.delete(sourceMembership.id);
  return {
    action: "system_admin_membership_removed",
    beforeActiveGroupId,
    afterActiveGroupId:
      targetUser.activeGroupId === sourceGroup!.id ? undefined : beforeActiveGroupId,
    beforeMembershipStatus: "member",
    afterMembershipStatus: "none",
    notificationGroupIds: [sourceGroup!.id],
  };
}

/** グループ間の所属付替えを実行する。 */
async function executeTransferMembership(
  deps: Deps,
  targetUser: TargetUser,
  sourceGroup: MembershipOperationContext["sourceGroup"],
  targetGroup: MembershipOperationContext["targetGroup"],
  sourceMembership: MembershipOperationContext["sourceMembership"],
  targetMembership: MembershipOperationContext["targetMembership"],
  beforeActiveGroupId: string | undefined,
): Promise<MembershipOperationOutcome> {
  if (!sourceMembership) throw new ConvexError("移動元グループの所属が見つかりません");
  if (sourceMembership.role === "owner") {
    throw new ConvexError("ownerの付替えはこの操作ではできません");
  }
  if (targetMembership) throw new ConvexError("移動先グループにすでに所属しています");
  await deps.memberships.delete(sourceMembership.id);
  await deps.memberships.insert({
    groupId: targetGroup!.id,
    userId: targetUser.userId,
    role: "member",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  return {
    action: "system_admin_membership_transferred",
    beforeActiveGroupId,
    afterActiveGroupId:
      targetUser.activeGroupId === sourceGroup!.id ? targetGroup!.id : beforeActiveGroupId,
    beforeMembershipStatus: "member",
    afterMembershipStatus: "member",
    notificationGroupIds: [sourceGroup!.id, targetGroup!.id],
  };
}

/** activeグループ設定のbefore/afterを組み立てる。 */
function executeSetActiveMembership(
  targetUser: TargetUser,
  targetGroup: MembershipOperationContext["targetGroup"],
  targetMembership: MembershipOperationContext["targetMembership"],
  beforeActiveGroupId: string | undefined,
): MembershipOperationOutcome {
  if (!targetMembership) throw new ConvexError("activeグループに指定する所属がありません");
  if (targetUser.activeGroupId === targetGroup!.id) {
    throw new ConvexError("すでにactiveグループに設定されています");
  }
  return {
    action: "system_admin_active_group_set",
    beforeActiveGroupId,
    afterActiveGroupId: targetGroup!.id,
    beforeMembershipStatus: targetMembership.role,
    afterMembershipStatus: targetMembership.role,
    notificationGroupIds: [targetGroup!.id],
  };
}

/** activeグループ解除のbefore/afterを組み立てる。 */
function executeClearActiveMembership(
  targetUser: TargetUser,
  clearActiveMembership: MembershipOperationContext["clearActiveMembership"],
  beforeActiveGroupId: string | undefined,
): MembershipOperationOutcome {
  if (!targetUser.activeGroupId) throw new ConvexError("activeグループは未選択です");
  const membershipStatus = clearActiveMembership?.role ?? "none";
  return {
    action: "system_admin_active_group_cleared",
    beforeActiveGroupId,
    afterActiveGroupId: undefined,
    beforeMembershipStatus: membershipStatus,
    afterMembershipStatus: membershipStatus,
    notificationGroupIds: [targetUser.activeGroupId],
  };
}

/** 操作種別に応じてメンバーシップを変更し、監査用のbefore/afterを返す。 */
async function executeMembershipOperation(
  deps: Deps,
  args: MembershipOperationArgs,
  targetUser: TargetUser,
  context: MembershipOperationContext,
): Promise<MembershipOperationOutcome> {
  const beforeActiveGroupId = targetUser.activeGroupId;
  switch (args.operation) {
    case "add":
      return executeAddMembership(
        deps,
        targetUser,
        context.targetGroup,
        context.targetMembership,
        beforeActiveGroupId,
      );
    case "remove":
      return executeRemoveMembership(
        deps,
        targetUser,
        context.sourceGroup,
        context.sourceMembership,
        beforeActiveGroupId,
      );
    case "transfer":
      return executeTransferMembership(
        deps,
        targetUser,
        context.sourceGroup,
        context.targetGroup,
        context.sourceMembership,
        context.targetMembership,
        beforeActiveGroupId,
      );
    case "set_active":
      return executeSetActiveMembership(
        targetUser,
        context.targetGroup,
        context.targetMembership,
        beforeActiveGroupId,
      );
    case "clear_active":
      return executeClearActiveMembership(
        targetUser,
        context.clearActiveMembership,
        beforeActiveGroupId,
      );
  }
}

/** 操作結果に応じてユーザーのactiveグループを同期する。 */
async function syncActiveGroup(
  deps: Deps,
  targetUser: TargetUser,
  operation: MembershipOperation,
  beforeActiveGroupId: string | undefined,
  afterActiveGroupId: string | undefined,
) {
  if (operation === "set_active" || operation === "clear_active") {
    await deps.users.setActiveGroup(targetUser.docId, afterActiveGroupId, Date.now());
  } else if (afterActiveGroupId !== beforeActiveGroupId) {
    await deps.users.setActiveGroup(targetUser.docId, afterActiveGroupId, Date.now());
  }
}

/** メンバーシップ操作の監査ログを挿入する。 */
async function insertMembershipOperationAuditLog({
  deps,
  actor,
  targetUser,
  reason,
  context,
  outcome,
}: {
  deps: Deps;
  actor: ValidatedMembershipOperationRequest["actor"];
  targetUser: TargetUser;
  reason: string;
  context: MembershipOperationContext;
  outcome: Awaited<ReturnType<typeof executeMembershipOperation>>;
}) {
  const { sourceGroup, targetGroup, clearActiveGroup } = context;
  return deps.auditLogs.insert({
    action: outcome.action,
    actorType: "system_admin",
    actorUserId: actor.docId,
    targetKind: "user",
    targetUserId: targetUser.docId,
    targetDisplayNameSnapshot:
      targetUser.displayName?.trim() || targetUser.email || targetUser.userId,
    sourceGroupId: sourceGroup?.id ?? clearActiveGroup?.id,
    sourceGroupNameSnapshot: sourceGroup?.name ?? clearActiveGroup?.name,
    targetGroupId: targetGroup?.id,
    targetGroupNameSnapshot: targetGroup?.name,
    beforeMembershipStatus: outcome.beforeMembershipStatus,
    afterMembershipStatus: outcome.afterMembershipStatus,
    beforeActiveGroupId: outcome.beforeActiveGroupId,
    afterActiveGroupId: outcome.afterActiveGroupId,
    reason,
    result: "success",
    createdAt: Date.now(),
  });
}

/** システム管理者によるメンバーシップ操作を検証・実行・監査・通知する。 */
export async function systemAdminMembershipOperation(deps: Deps, args: MembershipOperationArgs) {
  const { actor, targetUser, reason } = await validateMembershipOperationRequest(deps, args);
  const context = await loadMembershipOperationContext(deps, args, targetUser);
  const outcome = await executeMembershipOperation(deps, args, targetUser, context);
  await syncActiveGroup(
    deps,
    targetUser,
    args.operation,
    outcome.beforeActiveGroupId,
    outcome.afterActiveGroupId,
  );
  const auditId = await insertMembershipOperationAuditLog({
    deps,
    actor,
    targetUser,
    reason,
    context,
    outcome,
  });
  await insertMembershipChangeNotifications(
    deps,
    auditId,
    targetUser.docId,
    outcome.notificationGroupIds,
    args.operation,
    context.sourceGroup?.id ?? context.clearActiveGroup?.id,
    context.targetGroup?.id,
  );
  return { operation: args.operation, status: "success" as const };
}
