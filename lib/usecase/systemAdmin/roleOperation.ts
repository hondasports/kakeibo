/**
 * systemAdminRoleOperation ユースケース（change_role / transfer_owner）。
 */
import { ConvexError } from "convex/values";
import {
  getNormalizeReasonErrorMessage,
  normalizeSystemAdminReason,
} from "../../domain/systemAdmin/reason";
import { parseAppEnvironmentLabel } from "../../domain/systemAdmin/environment";
import type { GroupRole } from "../../domain/groups/role";
import { assertAccountDeletionNotInProgress } from "../accountDeletion/classification";
import type { SystemAdminMutationDeps } from "./deps";
import { requireSystemAdminActor } from "./actor";
import { MAX_GROUP_OWNERS } from "../../domain/groups/role";
import { MAX_ACTIVE_SYSTEM_ADMINS } from "../../domain/systemAdmin/systemAdminStore";
import type { SystemAdminRoleOperation } from "../../domain/systemAdmin/roleOperation";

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

async function notify(
  deps: Pick<Deps, "memberships" | "users" | "admins" | "notifications">,
  auditId: string,
  targetUserId: string,
  groupId: string,
  operation: string,
  extraRecipientUserId?: string,
) {
  const recipients = new Set<string>([targetUserId]);
  if (extraRecipientUserId) recipients.add(extraRecipientUserId);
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
  for (const recipientUserId of recipients) {
    const dedupeKey = `${auditId}:${recipientUserId}`;
    const existing = await deps.notifications.findByDedupeKey(dedupeKey);
    if (existing) continue;
    await deps.notifications.insert({
      action: "system_admin_membership_changed",
      recipientUserId,
      targetUserId,
      dedupeKey,
      payloadJson: JSON.stringify({
        operation,
        groupId,
        targetUserId,
        environment: parseAppEnvironmentLabel(process.env.APP_DISPLAY_ENV) ?? "unknown",
      }),
      createdAt: Date.now(),
    });
  }
}

type RoleOperationArgs = {
  tokenIdentifier: string;
  operation: SystemAdminRoleOperation;
  groupId: string;
  targetUserId: string;
  sourceOwnerUserId?: string;
  newRole?: GroupRole;
  reason: string;
};

type MembershipRecord = NonNullable<Awaited<ReturnType<Deps["memberships"]["findByGroupAndUser"]>>>;

/** 操作対象の管理者・group・membershipを検証して読み込む。 */
async function loadRoleOperationContext(deps: Deps, args: RoleOperationArgs) {
  const actor = await requireSystemAdminActor(deps, args.tokenIdentifier);
  const reasonResult = normalizeSystemAdminReason(args.reason);
  if (!reasonResult.success)
    throw new ConvexError(getNormalizeReasonErrorMessage(reasonResult.error));
  const group = await deps.groups.get(args.groupId);
  if (!group || group.status !== "active")
    throw new ConvexError("active状態のグループだけを指定できます");
  const target = await deps.users.findByDocId(args.targetUserId);
  if (!target) throw new ConvexError("対象ユーザーが存在しません");
  const targetMembership = await deps.memberships.findByGroupAndUser(args.groupId, target.userId);
  if (!targetMembership) throw new ConvexError("対象ユーザーはこのgroupのmemberではありません");
  await assertAccountDeletionNotInProgress(
    { requests: deps.accountDeletionRequests },
    target.userId,
  );
  const owners = await deps.memberships.listByGroupAndRole(
    args.groupId,
    "owner",
    MAX_GROUP_OWNERS + 1,
  );
  if (owners.length > MAX_GROUP_OWNERS) throw new ConvexError("owner数が上限を超えています");
  return {
    actor,
    group,
    owners,
    reason: reasonResult.reason,
    target,
    targetMembership,
  };
}

/** role変更の指定とowner数の制約を検証する。 */
function validateRoleChange(
  args: RoleOperationArgs,
  targetMembership: MembershipRecord,
  ownerCount: number,
): GroupRole {
  if (!args.newRole || args.sourceOwnerUserId) throw new ConvexError("role変更の指定が不正です");
  if (args.newRole === targetMembership.role) throw new ConvexError("すでに同じroleです");
  if (args.newRole === "owner" && ownerCount === 0)
    throw new ConvexError("owner不在groupは専用の復旧フローを使ってください");
  if (args.newRole === "member" && ownerCount <= 1)
    throw new ConvexError("最後のownerはmemberへ変更できません");
  return args.newRole;
}

/** owner付替えの指定と付替え元を検証して読み込む。 */
async function loadOwnerTransferSource(
  deps: Deps,
  args: RoleOperationArgs,
  targetMembership: MembershipRecord,
) {
  if (args.newRole || !args.sourceOwnerUserId || args.sourceOwnerUserId === args.targetUserId)
    throw new ConvexError("owner付替えの指定が不正です");
  const source = await deps.users.findByDocId(args.sourceOwnerUserId);
  if (!source) throw new ConvexError("付替え元ユーザーが存在しません");
  await assertAccountDeletionNotInProgress(
    { requests: deps.accountDeletionRequests },
    source.userId,
  );
  const sourceMembership = await deps.memberships.findByGroupAndUser(args.groupId, source.userId);
  if (!sourceMembership || sourceMembership.role !== "owner")
    throw new ConvexError("付替え元はownerではありません");
  if (targetMembership.role !== "member")
    throw new ConvexError("付替え先はmemberである必要があります");
  return { source, sourceMembership };
}

/** role変更またはowner付替えをmembershipへ適用する。 */
async function applyRoleOperation({
  args,
  deps,
  owners,
  targetMembership,
}: {
  args: RoleOperationArgs;
  deps: Deps;
  owners: MembershipRecord[];
  targetMembership: MembershipRecord;
}) {
  if (args.operation === "change_role") {
    const afterRole = validateRoleChange(args, targetMembership, owners.length);
    await deps.memberships.patch(targetMembership.id, { role: afterRole, updatedAt: Date.now() });
    return {
      action: "system_admin_group_role_changed" as const,
      afterRole,
      sourceUser: undefined,
    };
  }

  const { source, sourceMembership } = await loadOwnerTransferSource(deps, args, targetMembership);
  await deps.memberships.patch(targetMembership.id, { role: "owner", updatedAt: Date.now() });
  await deps.memberships.patch(sourceMembership.id, { role: "member", updatedAt: Date.now() });
  return {
    action: "system_admin_group_owner_transferred" as const,
    afterRole: "owner" as const,
    sourceUser: source,
  };
}

/** 操作後のowner数を導出する。 */
function resolveAfterOwnerCount(
  args: RoleOperationArgs,
  afterRole: GroupRole,
  beforeCount: number,
) {
  if (args.operation !== "change_role") return beforeCount;
  return afterRole === "member" ? beforeCount - 1 : beforeCount + 1;
}

/** role操作の監査ログを記録する。 */
async function insertRoleOperationAudit({
  args,
  context,
  deps,
  operation,
}: {
  args: RoleOperationArgs;
  context: Awaited<ReturnType<typeof loadRoleOperationContext>>;
  deps: Deps;
  operation: Awaited<ReturnType<typeof applyRoleOperation>>;
}) {
  return deps.auditLogs.insert({
    action: operation.action,
    actorType: "system_admin",
    actorUserId: context.actor.user.docId,
    targetKind: "group",
    targetUserId: context.target.docId,
    targetId: args.groupId,
    targetDisplayNameSnapshot: context.target.displayName,
    sourceUserId: operation.sourceUser?.docId,
    sourceUserDisplayNameSnapshot: operation.sourceUser?.displayName,
    reason: context.reason,
    beforeMembershipStatus: context.targetMembership.role,
    afterMembershipStatus: operation.afterRole,
    beforeOwnerCount: context.owners.length,
    afterOwnerCount: resolveAfterOwnerCount(args, operation.afterRole, context.owners.length),
    sourceGroupId: args.groupId,
    sourceGroupNameSnapshot: context.group.name,
    result: "success",
    createdAt: Date.now(),
  });
}

/** system adminによるgroup内role操作を適用し監査・通知する。 */
export async function systemAdminRoleOperation(deps: Deps, args: RoleOperationArgs): Promise<null> {
  const context = await loadRoleOperationContext(deps, args);
  const operation = await applyRoleOperation({
    args,
    deps,
    owners: context.owners,
    targetMembership: context.targetMembership,
  });
  const auditId = await insertRoleOperationAudit({ args, context, deps, operation });
  await notify(
    deps,
    auditId,
    context.target.docId,
    args.groupId,
    args.operation,
    args.operation === "transfer_owner" ? args.sourceOwnerUserId : undefined,
  );
  return null;
}
