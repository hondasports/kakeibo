/**
 * 退会準備バッチ（internalMutation）。
 * ユーザーの membership を bounded な件数ずつ評価し、共有グループの離脱と
 * sole-owner グループの bounded purge job 作成を行う。
 */
import { ACCOUNT_DELETION_WORKFLOW_BATCH_SIZE } from "./constants";
import type { AccountDeletionMutationDeps } from "./deps";

type PrepareAccountDeletionDeps = Pick<
  AccountDeletionMutationDeps,
  | "requests"
  | "purges"
  | "memberships"
  | "groups"
  | "users"
  | "groupDeletionJobs"
  | "groupDeletionWorkflow"
  | "invitationCleanup"
  | "residualIdentifiers"
  | "scheduler"
>;

type MembershipPage = Awaited<
  ReturnType<PrepareAccountDeletionDeps["memberships"]["paginateByUser"]>
>;
type Membership = MembershipPage["page"][number];
type UserRecord = Awaited<ReturnType<PrepareAccountDeletionDeps["users"]["findByUserId"]>>;

/** 退会準備を進められない要求状態か判定する。 */
function isPreparationStoppedStatus(status: string) {
  return (
    status === "completed" ||
    status === "failed" ||
    status === "deleting_identity" ||
    status === "identity_deleted" ||
    status === "finalization_retry_wait"
  );
}

/** 退会要求を失敗状態へ確定する。 */
async function failPreparationRequest(
  deps: PrepareAccountDeletionDeps,
  requestId: string,
  errorCode: string,
  errorMessage: string,
) {
  await deps.requests.patch(requestId, {
    status: "failed",
    lastErrorCode: errorCode,
    lastErrorMessage: errorMessage,
    updatedAt: Date.now(),
  });
}

/** membershipを削除し、同じメール宛の招待を取り消してから削除する。 */
async function removeMembershipAndRevokeInvitations(
  deps: PrepareAccountDeletionDeps,
  membership: Membership,
  user: UserRecord,
) {
  await deps.memberships.delete(membership.id);
  if (user?.email) {
    await deps.invitationCleanup.revokeForEmail(membership.groupId, user.email);
    await deps.residualIdentifiers.deleteGroupInvitationsForEmail({
      groupId: membership.groupId,
      email: user.email,
      userId: membership.userId,
    });
  }
}

/** sole-ownerグループの削除jobと退会purgeの対応を用意する。 */
async function ensureSoleOwnerGroupPurge({
  deps,
  groupName,
  membership,
  requestId,
}: {
  deps: PrepareAccountDeletionDeps;
  groupName: string;
  membership: Membership;
  requestId: string;
}) {
  const targetGroupIdSnapshot = membership.groupId.toString();
  const activeJob = await deps.groupDeletionJobs.findActiveByTargetSnapshot(targetGroupIdSnapshot);
  if (activeJob && activeJob.source !== "account_deletion") return "conflict" as const;
  const jobId =
    activeJob !== null
      ? activeJob.id
      : await deps.groupDeletionWorkflow.start({
          groupId: membership.groupId,
          source: "account_deletion",
        });
  const existingRelation = await deps.purges.findByGroupDeletionJobId(jobId);
  if (!existingRelation) {
    const now = Date.now();
    await deps.purges.insert({
      requestId,
      groupDeletionJobId: jobId,
      targetGroupIdSnapshot,
      targetGroupNameSnapshot: groupName,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    });
  }
  return "ready" as const;
}

/** membership1件を退会準備の状態へ進める。 */
async function prepareMembershipForAccountDeletion({
  deps,
  membership,
  requestId,
  user,
}: {
  deps: PrepareAccountDeletionDeps;
  membership: Membership;
  requestId: string;
  user: UserRecord;
}) {
  const group = await deps.groups.get(membership.groupId);
  if (!group) {
    await deps.memberships.delete(membership.id);
    return "continue" as const;
  }
  const members = await deps.memberships.listByGroup(membership.groupId, 10_000);
  const memberCount = members.length;
  const ownerCount = members.filter((row) => row.role === "owner").length;
  if (membership.role === "member" || ownerCount >= 2) {
    await removeMembershipAndRevokeInvitations(deps, membership, user);
    return "continue" as const;
  }
  if (memberCount !== 1) {
    await failPreparationRequest(
      deps,
      requestId,
      "account_deletion_blocked_by_membership_change",
      "グループの所有者状態が変わったため退会処理を停止しました。",
    );
    return "stop" as const;
  }
  const purgeState = await ensureSoleOwnerGroupPurge({
    deps,
    groupName: group.name,
    membership,
    requestId,
  });
  if (purgeState === "conflict") {
    await failPreparationRequest(
      deps,
      requestId,
      "group_deletion_conflict",
      "グループの別の削除処理と競合したため退会処理を停止しました。",
    );
    return "stop" as const;
  }
  return "continue" as const;
}

/** ページ処理結果に応じて退会要求と次回実行を更新する。 */
async function finalizePreparationPage(
  deps: PrepareAccountDeletionDeps,
  requestId: string,
  page: MembershipPage,
) {
  const now = Date.now();
  if (page.isDone) {
    await deps.requests.patch(requestId, {
      status: "purging_groups",
      preparationCursor: undefined,
      preparationCompletedAt: now,
      updatedAt: now,
    });
    await deps.scheduler.scheduleProcess(requestId);
    return;
  }
  await deps.requests.patch(requestId, {
    status: "preparing_groups",
    preparationCursor: page.continueCursor,
    updatedAt: now,
  });
  await deps.scheduler.schedulePrepareBatch(requestId);
}

/** 退会準備対象のmembershipを1ページ処理する。 */
export async function prepareAccountDeletionBatch(
  deps: PrepareAccountDeletionDeps,
  args: { requestId: string },
): Promise<void> {
  const request = await deps.requests.get(args.requestId);
  if (!request || isPreparationStoppedStatus(request.status)) return;
  const page = await deps.memberships.paginateByUser(
    request.userId,
    request.preparationCursor ?? null,
    ACCOUNT_DELETION_WORKFLOW_BATCH_SIZE,
  );
  const user = await deps.users.findByUserId(request.userId);
  for (const membership of page.page) {
    const result = await prepareMembershipForAccountDeletion({
      deps,
      membership,
      requestId: args.requestId,
      user,
    });
    if (result === "stop") return;
  }
  await finalizePreparationPage(deps, args.requestId, page);
}
