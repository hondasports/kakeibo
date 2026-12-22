/**
 * グループ purge 連携の進捗確認（internalMutation）。
 * pending/running 関連を子ジョブの状態へ同期し、全完了なら requested へ、
 * 未完了なら60秒後に再スケジュール、失敗があれば failed へ遷移させる。
 */
import { ACCOUNT_DELETION_WORKFLOW_BATCH_SIZE } from "./constants";
import type { AccountDeletionMutationDeps } from "./deps";
import type { AccountDeletionPurgeOutcome } from "../../domain/accountDeletion/request";
const PURGE_POLL_DELAY_MS = 60_000;

type AdvancePurgeResult = AccountDeletionPurgeOutcome;

type PurgeDeps = Pick<
  AccountDeletionMutationDeps,
  "requests" | "purges" | "groupDeletionJobs" | "scheduler"
>;
type PurgeRelation = Awaited<ReturnType<PurgeDeps["purges"]["takeByRequestAndStatus"]>>[number];
type GroupDeletionJob = NonNullable<Awaited<ReturnType<PurgeDeps["groupDeletionJobs"]["get"]>>>;

/** purge対象のpending/running relationをbatchサイズまで読む。 */
async function loadPurgeRelations(deps: PurgeDeps, requestId: string) {
  const pendingRelations = await deps.purges.takeByRequestAndStatus(
    requestId,
    "pending",
    ACCOUNT_DELETION_WORKFLOW_BATCH_SIZE,
  );
  const runningRelations = await deps.purges.takeByRequestAndStatus(
    requestId,
    "running",
    ACCOUNT_DELETION_WORKFLOW_BATCH_SIZE,
  );
  return [...pendingRelations, ...runningRelations].slice(0, ACCOUNT_DELETION_WORKFLOW_BATCH_SIZE);
}

/** relationと退会requestを同じpurge失敗状態へ記録する。 */
async function failPurgeRelationAndRequest({
  deps,
  errorCode,
  errorMessage,
  relation,
  requestId,
}: {
  deps: PurgeDeps;
  errorCode: string;
  errorMessage: string;
  relation: PurgeRelation;
  requestId: string;
}) {
  await deps.purges.patch(relation.id, {
    status: "failed",
    lastErrorCode: errorCode,
    lastErrorMessage: errorMessage,
    updatedAt: Date.now(),
  });
  await deps.requests.patch(requestId, {
    status: "failed",
    lastErrorCode: errorCode,
    lastErrorMessage: errorMessage,
    updatedAt: Date.now(),
  });
}

/** relationを子グループ削除jobの現在状態へ同期する。 */
async function syncPurgeRelationWithJob({
  deps,
  job,
  relation,
  requestId,
}: {
  deps: PurgeDeps;
  job: GroupDeletionJob | null;
  relation: PurgeRelation;
  requestId: string;
}) {
  if (!job) {
    await failPurgeRelationAndRequest({
      deps,
      errorCode: "group_purge_job_missing",
      errorMessage: "グループ削除ジョブが見つかりません。",
      relation,
      requestId,
    });
    return "failed" as const;
  }
  if (job.status === "failed") {
    await failPurgeRelationAndRequest({
      deps,
      errorCode: job.lastErrorCategory ?? "group_purge_failed",
      errorMessage: "グループデータの削除に失敗しました。",
      relation,
      requestId,
    });
    return "failed" as const;
  }
  if (job.status === "completed") {
    await deps.purges.patch(relation.id, {
      status: "completed",
      completedAt: job.completedAt ?? Date.now(),
      updatedAt: Date.now(),
    });
  } else if (relation.status === "pending") {
    await deps.purges.patch(relation.id, { status: "running", updatedAt: Date.now() });
  }
  return "synced" as const;
}

/** 失敗したpurge relationの内容を退会requestへ反映する。 */
async function failRequestFromPurgeRelation({
  deps,
  relation,
  requestId,
}: {
  deps: PurgeDeps;
  relation: PurgeRelation;
  requestId: string;
}) {
  await deps.requests.patch(requestId, {
    status: "failed",
    lastErrorCode: relation.lastErrorCode ?? "group_purge_failed",
    lastErrorMessage: relation.lastErrorMessage ?? "グループデータの削除に失敗しました。",
    updatedAt: Date.now(),
  });
}

/** 同期後のpurge集合状態から退会requestの次状態を決める。 */
async function resolvePurgeRequestOutcome(
  deps: PurgeDeps,
  requestId: string,
): Promise<AdvancePurgeResult> {
  const pending = await deps.purges.takeByRequestAndStatus(requestId, "pending", 1);
  const failed = await deps.purges.takeByRequestAndStatus(requestId, "failed", 1);
  if (failed.length > 0) {
    await failRequestFromPurgeRelation({ deps, relation: failed[0], requestId });
    return "failed";
  }
  const running = await deps.purges.takeByRequestAndStatus(requestId, "running", 1);
  if (pending.length > 0 || running.length > 0) {
    await deps.scheduler.scheduleProcess(requestId, PURGE_POLL_DELAY_MS);
    return "waiting";
  }
  await deps.requests.patch(requestId, { status: "requested", updatedAt: Date.now() });
  return "ready";
}

export async function advanceAccountDeletionPurge(
  deps: PurgeDeps,
  args: { requestId: string },
): Promise<AdvancePurgeResult> {
  const request = await deps.requests.get(args.requestId);
  if (!request || request.status === "completed") return "ready";
  if (request.status === "failed") return "failed";
  if (request.status === "preparing_groups" && !request.preparationCompletedAt) {
    await deps.scheduler.schedulePrepareBatch(args.requestId);
    return "waiting";
  }

  const relations = await loadPurgeRelations(deps, args.requestId);
  for (const relation of relations) {
    const job = await deps.groupDeletionJobs.get(relation.groupDeletionJobId);
    const result = await syncPurgeRelationWithJob({
      deps,
      job,
      relation,
      requestId: args.requestId,
    });
    if (result === "failed") return "failed";
  }
  return resolvePurgeRequestOutcome(deps, args.requestId);
}
