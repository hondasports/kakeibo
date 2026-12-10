import { ConvexError, v } from "convex/values";
import { RECEIPT_ANALYSIS_JOB_STATUSES } from "../../lib/domain/receiptAnalysisJobs/records";
import { internalMutation, internalQuery } from "../_generated/server";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  getReceiptAnalysisBatchDocument,
  getReceiptAnalysisJobDocument,
} from "../../lib/convex/receiptAnalysisJobs/convexReceiptAnalysisStore";
import { createReceiptAnalysisMutationDeps } from "../../lib/convex/receiptAnalysisJobs/receiptAnalysisDeps";
import { ReceiptAnalysisJobDomainError } from "../../lib/domain/receiptAnalysisJobs/rules";
import {
  RECEIPT_ANALYSIS_DAILY_LIMIT_WARNING_TAG,
  withDailyLimitWarningTag,
  withoutDailyLimitWarningTag,
} from "../../lib/domain/receiptAnalysisJobs/dailyUsage";
import { consumeReceiptAnalysisDailyUsage } from "../../lib/convex/receiptAnalysisJobs/dailyUsageConsumption";
import {
  deleteReceiptAnalysisDataByUserBatch as deleteUserDataBatch,
  finalizeReceiptAnalysisAttempt,
  recomputeReceiptAnalysisBatchProgress,
  recoverStaleReceiptAnalysisJobs as recoverStaleJobs,
  scheduleAiReviewNotificationIfNeeded as scheduleNotification,
  updateReceiptAnalysisJobStatus,
} from "../../lib/usecase/receiptAnalysisJobs/operations";
import { requireGroupMembershipForGroup } from "../groups/membership";
import { toConvexEndpointError } from "../lib/errors";
import type { DraftResultImageJobStatus } from "../../lib/domain/receiptAnalysisJobs/status";
import { DRAFT_RESULT_IMAGE_JOB_STATUSES } from "../../lib/domain/receiptAnalysisJobs/status";

export { isTerminalImageJobStatus } from "../../lib/domain/receiptAnalysisJobs/status";

function convexError(error: unknown): never {
  toConvexEndpointError(error, [ReceiptAnalysisJobDomainError]);
}

export async function getBatchByIdHandler(
  ctx: QueryCtx,
  { batchId }: { batchId: Id<"receiptAnalysisBatches"> },
) {
  return await getReceiptAnalysisBatchDocument(ctx, batchId);
}

export async function scheduleAiReviewNotificationIfNeeded(
  ctx: MutationCtx,
  { batchId, status }: { batchId: Id<"receiptAnalysisBatches">; status: string },
) {
  await scheduleNotification(createReceiptAnalysisMutationDeps(ctx), batchId, status);
}

type UpdateJobStatusArgs = {
  jobId: Id<"receiptAnalysisImageJobs">;
  status: "running" | "ready" | "needs_review" | "failed";
  draftId?: Id<"aiExpenseDrafts">;
  error?: string;
  expectedDraftId?: Id<"aiExpenseDrafts"> | null;
};

type ReceiptAnalysisMutationDeps = ReturnType<typeof createReceiptAnalysisMutationDeps>;

/** 開始確定の対象が queued 状態の期待される job か判定する。 */
function isFreshQueuedJobStart(
  job: Doc<"receiptAnalysisImageJobs"> | null,
  expectedDraftId: Id<"aiExpenseDrafts"> | null | undefined,
): job is Doc<"receiptAnalysisImageJobs"> {
  const expectedMatches =
    expectedDraftId === undefined || (job?.draftId ?? null) === expectedDraftId;
  return Boolean(job && job.status === "queued" && expectedMatches);
}

/** 保持する失敗下書きへ日次上限タグを付け直す。 */
async function tagPreservedDraftWithDailyLimit(
  deps: ReceiptAnalysisMutationDeps,
  job: Doc<"receiptAnalysisImageJobs">,
) {
  if (job.draftId === undefined) return;
  const preservedDraft = await deps.store.getDraft(job.draftId);
  // job の参照に旧データの不整合があっても、他グループの下書きの警告は更新しない
  if (
    preservedDraft &&
    preservedDraft.groupId === job.groupId &&
    preservedDraft.status === "failed"
  ) {
    await deps.store.setDraftWarnings(
      job.draftId,
      withDailyLimitWarningTag(preservedDraft.warnings ?? []),
    );
  }
}

/** 日次上限に達した job を失敗終端として確定する。 */
async function failJobForDailyLimit({
  ctx,
  deps,
  job,
  now,
  userId,
}: {
  ctx: MutationCtx;
  deps: ReceiptAnalysisMutationDeps;
  job: Doc<"receiptAnalysisImageJobs">;
  now: number;
  userId: string;
}) {
  // 上限到達時は有料解析を行わず job を failed に確定し、バッチを整合させる。
  // 通常の解析失敗と同じく失敗下書きを作り、失敗表示・再試行・通知の既存経路に乗せる。
  // 再試行元の下書きがある場合は新しい下書きで置き換えず、既存の下書きを保持する。
  // ここでは throw せず戻り値で拒否理由を返す。throw すると job 確定ごと rollback する。
  let failedDraftId = job.draftId;
  if (failedDraftId === undefined) {
    failedDraftId = (await deps.store.insertFailedAnalysisDraft({
      groupId: job.groupId,
      createdByUserId: userId,
      imageFileName: job.fileName,
      warning: RECEIPT_ANALYSIS_DAILY_LIMIT_WARNING_TAG,
    })) as Id<"aiExpenseDrafts">;
  }
  // 保持する既存下書きが失敗表示の対象（status: failed）のときだけタグを再度付けて、
  // 上限による案内がカードに残るようにする。下書きの内容や他の警告は保持する。
  // 確認待ち（needs_review 等）の下書きには触れない。警告へタグを足すと
  // 「レシート合計だけ保存」の再判定が読み取り警告とみなして low_confidence を付け、
  // 税情報付きの下書きが登録待ちへ進めなくなるため。
  await tagPreservedDraftWithDailyLimit(deps, job);
  await ctx.db.patch(job._id, {
    status: "failed",
    draftId: failedDraftId,
    error: RECEIPT_ANALYSIS_DAILY_LIMIT_WARNING_TAG,
    updatedAt: now,
  });
  // 終端確定なので batch の進捗を job の実状態から再計算する。
  // 停止回復を経た再試行（初回が未計上）でも終端が件数へ反映され、バッチは待ち状態に残らない。
  await recomputeReceiptAnalysisBatchProgress(deps.store, job.batchId, now);
  // 通常の解析失敗と同じく、確認を促す通知のスケジュール経路にも乗せる
  await scheduleNotification(deps, job.batchId, "failed", now);
  return { applied: false, denialReason: "daily_limit" as const };
}

/** 再解析開始が確定した既存下書きから日次上限タグを外す。 */
async function clearDailyLimitWarningFromPreservedDraft(
  deps: ReceiptAnalysisMutationDeps,
  job: Doc<"receiptAnalysisImageJobs">,
) {
  if (job.draftId === undefined) return;
  const preservedDraft = await deps.store.getDraft(job.draftId);
  // job の参照に旧データの不整合があっても、他グループの下書きの警告は更新しない
  if (preservedDraft?.warnings && preservedDraft.groupId === job.groupId) {
    const nextWarnings = withoutDailyLimitWarningTag(preservedDraft.warnings);
    if (nextWarnings.length !== preservedDraft.warnings.length) {
      await deps.store.setDraftWarnings(job.draftId, nextWarnings);
    }
  }
}

/** running 遷移の開始条件と日次利用枠を確定する。 */
async function prepareRunningStatusUpdate(ctx: MutationCtx, args: UpdateJobStatusArgs) {
  if (args.status !== "running") return null;
  // 有料解析の開始確定と日次上限の消費を同一 mutation で行う。
  // usecase 側の遷移ガード（queued かつ expectedDraftId 一致）と同じ条件のときだけ枠を消費し、
  // 重複起動や状態遷移済みの job では消費しない。同一トランザクション内なので読み書きの間に状態は変わらない。
  const job = await ctx.db.get(args.jobId);
  if (!isFreshQueuedJobStart(job, args.expectedDraftId)) return null;

  // 開始確定と同じ transaction で認証済み主体の所属を確認する。action 側の確認後に
  // 所属が変わったケースもここで拒否でき、失敗下書きの作成者を利用者単位に保てる。
  // 所属・グループを確認できない場合は throw して開始を確定しない（書き込み前なので
  // rollback してよい）。
  const membership = await requireGroupMembershipForGroup(ctx, job.groupId);
  const now = Date.now();
  const deps = createReceiptAnalysisMutationDeps(ctx);
  const consumption = await consumeReceiptAnalysisDailyUsage(ctx, job.groupId, now);
  if (!consumption.consumed) {
    return failJobForDailyLimit({ ctx, deps, job, now, userId: membership.userId });
  }
  // 上限を通過して既存下書きの再解析開始が確定したので、前回の上限タグはここで外す。
  // 正常終了・別理由の失敗・停止回復のどの終端でも古い上限理由が残らないよう、
  // 開始確定の入口で一律に処理する。完全一致タグだけを外し、他の警告・編集・更新時刻は維持する。
  await clearDailyLimitWarningFromPreservedDraft(deps, job);
  return null;
}

/** 画像解析 job の状態遷移を日次上限の判定付きで適用する。 */
export async function updateJobStatusHandler(ctx: MutationCtx, args: UpdateJobStatusArgs) {
  try {
    const dailyLimitDenial = await prepareRunningStatusUpdate(ctx, args);
    if (dailyLimitDenial) return dailyLimitDenial;
    return await updateReceiptAnalysisJobStatus(createReceiptAnalysisMutationDeps(ctx), args);
  } catch (error) {
    convexError(error);
  }
}

export async function finalizeAnalysisAttemptHandler(
  ctx: MutationCtx,
  args: {
    jobId: Id<"receiptAnalysisImageJobs">;
    groupId?: Id<"groups">;
    expectedDraftId: Id<"aiExpenseDrafts"> | null;
    expectedDraftUpdatedAt?: number;
    newDraftId: Id<"aiExpenseDrafts">;
    status: DraftResultImageJobStatus;
    error?: string;
  },
) {
  try {
    return await finalizeReceiptAnalysisAttempt(createReceiptAnalysisMutationDeps(ctx), args);
  } catch (error) {
    convexError(error);
  }
}

export async function recomputeBatchProgressHandler(
  ctx: MutationCtx,
  args: { batchId: Id<"receiptAnalysisBatches"> },
) {
  try {
    await recomputeReceiptAnalysisBatchProgress(
      createReceiptAnalysisMutationDeps(ctx).store,
      args.batchId,
    );
  } catch (error) {
    convexError(error);
  }
}

export async function getJobByIdHandler(
  ctx: QueryCtx,
  { jobId }: { jobId: Id<"receiptAnalysisImageJobs"> },
) {
  const job = await getReceiptAnalysisJobDocument(ctx, jobId);
  if (!job) throw new ConvexError("Job not found");
  return job;
}

export async function deleteReceiptAnalysisDataByUserBatchHandler(
  ctx: MutationCtx,
  args: { groupId: Id<"groups">; userId: string; limit?: number },
) {
  return deleteUserDataBatch(createReceiptAnalysisMutationDeps(ctx).store, args);
}

export async function recoverStaleReceiptAnalysisJobsHandler(ctx: MutationCtx) {
  return await recoverStaleJobs(createReceiptAnalysisMutationDeps(ctx));
}

const jobStatusValidator = v.union(
  ...RECEIPT_ANALYSIS_JOB_STATUSES.map((status) => v.literal(status)),
);

export const updateJobStatus = internalMutation({
  args: {
    jobId: v.id("receiptAnalysisImageJobs"),
    status: jobStatusValidator,
    draftId: v.optional(v.id("aiExpenseDrafts")),
    error: v.optional(v.string()),
    expectedDraftId: v.optional(v.union(v.id("aiExpenseDrafts"), v.null())),
  },
  handler: updateJobStatusHandler,
});

const draftResultImageJobStatusValidator = v.union(
  ...DRAFT_RESULT_IMAGE_JOB_STATUSES.map((status) => v.literal(status)),
);

export const finalizeAnalysisAttempt = internalMutation({
  args: {
    jobId: v.id("receiptAnalysisImageJobs"),
    groupId: v.optional(v.id("groups")),
    expectedDraftId: v.union(v.id("aiExpenseDrafts"), v.null()),
    expectedDraftUpdatedAt: v.optional(v.number()),
    newDraftId: v.id("aiExpenseDrafts"),
    status: draftResultImageJobStatusValidator,
    error: v.optional(v.string()),
  },
  handler: finalizeAnalysisAttemptHandler,
});

export const recomputeBatchProgress = internalMutation({
  args: { batchId: v.id("receiptAnalysisBatches") },
  handler: recomputeBatchProgressHandler,
});

// デプロイ開始前に起動した旧 analyzeImageJob action は、処理終了時に旧2 mutation 名を
// 別トランザクションの runMutation で呼ぶ。Convex のデプロイをまたいでも job 終端後の
// バッチ更新が失敗しないよう、旧名と旧 {batchId} 引数を冪等な再計算へ接続して維持する。
// 再計算は job の実状態から導くため、旧経路が2つを順に呼んでも件数を重複加算しない。
export const incrementBatchProcessedCount = internalMutation({
  args: { batchId: v.id("receiptAnalysisBatches") },
  handler: recomputeBatchProgressHandler,
});

export const finalizeBatchStatus = internalMutation({
  args: { batchId: v.id("receiptAnalysisBatches") },
  handler: recomputeBatchProgressHandler,
});

export const getBatchById = internalQuery({
  args: { batchId: v.id("receiptAnalysisBatches") },
  handler: getBatchByIdHandler,
});

export const getJobById = internalQuery({
  args: { jobId: v.id("receiptAnalysisImageJobs") },
  handler: getJobByIdHandler,
});

export const deleteReceiptAnalysisDataByUserBatch = internalMutation({
  args: {
    groupId: v.id("groups"),
    userId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: deleteReceiptAnalysisDataByUserBatchHandler,
});

export const recoverStaleReceiptAnalysisJobs = internalMutation({
  args: {},
  handler: recoverStaleReceiptAnalysisJobsHandler,
});

/**
 * LINE画像経路の有料解析の開始に先立って、グループの日次利用枠を1消費する。
 * Web経路と同じ枠（groups.receiptAnalysisDailyUsage・日本時間の暦日100回）を共有する。
 * 認証は行わない。LINE経路は連携・同意・グループ解決を webhook 処理側で済ませた上で
 * この internal mutation を呼ぶ（Web のジョブ開始経路の所属再確認とは経路が異なる）。
 */
export const consumeAnalysisDailyUsage = internalMutation({
  args: { groupId: v.id("groups") },
  returns: v.object({ consumed: v.boolean() }),
  handler: async (ctx, args) => {
    return await consumeReceiptAnalysisDailyUsage(ctx, args.groupId, Date.now());
  },
});
