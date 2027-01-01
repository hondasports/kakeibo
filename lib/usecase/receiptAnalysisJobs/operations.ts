import type {
  ReceiptAnalysisScheduler,
  ReceiptAnalysisStore,
} from "../../domain/receiptAnalysisJobs/store";
import {
  ACTIVE_RECEIPT_ANALYSIS_JOB_STATUSES,
  type ReceiptAnalysisBatchRecord,
  type ReceiptAnalysisJobRecord,
  type ReceiptAnalysisJobStatus,
} from "../../domain/receiptAnalysisJobs/records";
import {
  canAnalyzeReceiptAnalysisJob,
  canCancelReceiptAnalysisJob,
  canRetryReceiptAnalysisJob,
  clampReceiptAnalysisCleanupLimit,
  MAX_RECEIPT_ANALYSIS_ACTIVE_JOBS,
  MAX_RECEIPT_ANALYSIS_BATCH_FILES,
  RECEIPT_ANALYSIS_BATCH_FILE_LIMIT_ERROR,
  MAX_RECEIPT_ANALYSIS_FILE_NAME_BYTES,
  RECEIPT_ANALYSIS_GROUP_SCOPE_ERROR,
  RECEIPT_ANALYSIS_STALE_JOB_ERROR,
  RECEIPT_ANALYSIS_STALE_JOB_MS,
  RECEIPT_ANALYSIS_STALE_RECOVERY_BATCH_SIZE,
  isActiveReceiptAnalysisJobStatus,
  ReceiptAnalysisJobDomainError,
  resolveReceiptAnalysisBatchStatus,
  shouldScheduleAiReviewNotification,
} from "../../domain/receiptAnalysisJobs/rules";
import type { DraftResultImageJobStatus } from "../../domain/receiptAnalysisJobs/status";
import { isTerminalImageJobStatus } from "../../domain/receiptAnalysisJobs/status";

export async function scheduleAiReviewNotificationIfNeeded(
  deps: { store: ReceiptAnalysisStore; scheduler: ReceiptAnalysisScheduler },
  batchId: string,
  status: string,
  now = Date.now(),
): Promise<void> {
  if (!shouldScheduleAiReviewNotification(status, false)) return;
  const batch = await deps.store.getBatch(batchId);
  if (
    !batch ||
    !shouldScheduleAiReviewNotification(status, Boolean(batch.aiReviewNotificationScheduledAt))
  )
    return;
  await deps.store.patchBatch(batchId, { aiReviewNotificationScheduledAt: now, updatedAt: now });
  await deps.scheduler.scheduleAiReviewCheck(60 * 60 * 1000, batchId);
}

async function assertReceiptAnalysisCapacity(
  store: ReceiptAnalysisStore,
  groupId: string,
  additionalJobs: number,
): Promise<void> {
  const firstRejectedCount = MAX_RECEIPT_ANALYSIS_ACTIVE_JOBS - additionalJobs + 1;
  const active = await store.listActiveJobsByGroup(groupId, firstRejectedCount);
  if (active.length >= firstRejectedCount) {
    throw new ReceiptAnalysisJobDomainError(
      `グループで同時に処理できる画像は${MAX_RECEIPT_ANALYSIS_ACTIVE_JOBS}枚までです。処理が終わってから再度お試しください`,
    );
  }
}

/** ファイル名リストの件数・名前長の入力条件を検証する。 */
function validateBatchFileNames(fileNames: string[]): void {
  if (fileNames.length === 0)
    throw new ReceiptAnalysisJobDomainError("At least one image file is required");
  if (fileNames.length > MAX_RECEIPT_ANALYSIS_BATCH_FILES)
    throw new ReceiptAnalysisJobDomainError(RECEIPT_ANALYSIS_BATCH_FILE_LIMIT_ERROR);
  const encoder = new TextEncoder();
  if (
    fileNames.some(
      (name) =>
        name.length > MAX_RECEIPT_ANALYSIS_FILE_NAME_BYTES ||
        encoder.encode(name).length > MAX_RECEIPT_ANALYSIS_FILE_NAME_BYTES,
    )
  ) {
    throw new ReceiptAnalysisJobDomainError(
      `画像のファイル名は${MAX_RECEIPT_ANALYSIS_FILE_NAME_BYTES}バイト以内にしてください`,
    );
  }
}

/** batch配下のjobをファイル名順にqueuedで挿入し、挿入済みrecordを返す。 */
async function insertQueuedJobs(
  store: ReceiptAnalysisStore,
  batchId: string,
  groupId: string,
  fileNames: string[],
  now: number,
): Promise<ReceiptAnalysisJobRecord[]> {
  const jobs: ReceiptAnalysisJobRecord[] = [];
  for (let imageIndex = 0; imageIndex < fileNames.length; imageIndex++) {
    const jobId = await store.insertJob({
      batchId,
      groupId,
      imageIndex,
      fileName: fileNames[imageIndex],
      status: "queued",
      createdAt: now,
      updatedAt: now,
    });
    const job = await store.getJob(jobId);
    if (job) jobs.push(job);
  }
  return jobs;
}

export async function createReceiptAnalysisBatch(
  store: ReceiptAnalysisStore,
  groupId: string,
  userId: string,
  fileNames: string[],
  now = Date.now(),
): Promise<{ batch: ReceiptAnalysisBatchRecord; jobs: ReceiptAnalysisJobRecord[] }> {
  validateBatchFileNames(fileNames);
  await assertReceiptAnalysisCapacity(store, groupId, fileNames.length);
  const batchId = await store.insertBatch({
    groupId,
    createdByUserId: userId,
    totalCount: fileNames.length,
    processedCount: 0,
    status: "queued",
    createdAt: now,
    updatedAt: now,
  });
  const jobs = await insertQueuedJobs(store, batchId, groupId, fileNames, now);
  const batch = await store.getBatch(batchId);
  if (!batch) throw new Error("Batch was not found after creation");
  return { batch, jobs };
}

export async function retryReceiptAnalysisJob(
  store: ReceiptAnalysisStore,
  groupId: string,
  jobId: string,
  now = Date.now(),
): Promise<void> {
  const job = await store.getJob(jobId);
  if (!job || job.groupId !== groupId) throw new ReceiptAnalysisJobDomainError("Job not found");
  if (!canRetryReceiptAnalysisJob(job.status)) {
    throw new ReceiptAnalysisJobDomainError("Only failed or needs_review jobs can be retried");
  }
  await assertReceiptAnalysisCapacity(store, groupId, 1);
  await store.clearJobFields(jobId, { status: "queued", clearError: true, updatedAt: now });
}

export async function cancelReceiptAnalysisJob(
  store: ReceiptAnalysisStore,
  groupId: string,
  jobId: string,
  now = Date.now(),
): Promise<void> {
  const job = await store.getJob(jobId);
  if (!job || job.groupId !== groupId) throw new ReceiptAnalysisJobDomainError("Job not found");
  if (!canCancelReceiptAnalysisJob(job.status)) {
    throw new ReceiptAnalysisJobDomainError("Ready jobs must be removed from the draft queue");
  }
  if (job.draftId !== undefined) await store.deleteDraftAndItems(job.draftId, job.groupId);
  await store.clearJobFields(jobId, {
    status: "cancelled",
    clearError: true,
    clearDraftId: true,
    updatedAt: now,
  });
  // cancel も終端なので、同じ mutation の中でバッチの進捗を再計算する。
  // 他の job が全て終端済みなら、ここでバッチが終端へ進む。
  await recomputeReceiptAnalysisBatchProgress(store, job.batchId, now);
}

export async function updateReceiptAnalysisJobStatus(
  deps: { store: ReceiptAnalysisStore; scheduler: ReceiptAnalysisScheduler },
  args: {
    jobId: string;
    status: "running" | DraftResultImageJobStatus;
    draftId?: string;
    error?: string;
    expectedDraftId?: string | null;
  },
  now = Date.now(),
): Promise<{ applied: boolean }> {
  const job = await deps.store.getJob(args.jobId);
  if (!job) {
    if (args.expectedDraftId !== undefined) return { applied: false };
    throw new ReceiptAnalysisJobDomainError("Job not found");
  }
  if (args.expectedDraftId !== undefined && (job.draftId ?? null) !== args.expectedDraftId)
    return { applied: false };
  if (job.status === "cancelled") {
    if (args.draftId !== undefined) await deps.store.deleteDraftAndItems(args.draftId, job.groupId);
    return { applied: false };
  }
  // running への遷移は有料解析の開始なので、queued 以外からは適用しない
  if (args.status === "running" && !canAnalyzeReceiptAnalysisJob(job.status))
    return { applied: false };
  await deps.store.patchJob(args.jobId, {
    status: args.status,
    ...(args.draftId === undefined ? {} : { draftId: args.draftId }),
    ...(args.error === undefined ? {} : { error: args.error }),
    updatedAt: now,
  });
  await scheduleAiReviewNotificationIfNeeded(deps, job.batchId, args.status, now);
  return { applied: true };
}

type FinalizeReceiptAnalysisDeps = {
  store: ReceiptAnalysisStore;
  scheduler: ReceiptAnalysisScheduler;
};

type FinalizeReceiptAnalysisArgs = {
  jobId: string;
  groupId?: string;
  expectedDraftId: string | null;
  expectedDraftUpdatedAt?: number;
  newDraftId: string;
  status: DraftResultImageJobStatus;
  error?: string;
};

/** job消失時に、他jobへリンクされていない新規draftだけを片付ける。 */
async function cleanupFinalizationWithoutJob(
  deps: FinalizeReceiptAnalysisDeps,
  args: FinalizeReceiptAnalysisArgs,
) {
  if (
    args.groupId !== undefined &&
    args.newDraftId !== args.expectedDraftId &&
    !(await deps.store.findJobByDraftId(args.newDraftId))
  ) {
    await deps.store.deleteDraftAndItems(args.newDraftId, args.groupId);
  }
  return { applied: false };
}

/** 実行中でないjobへの遅着を拒否し、採用しない新規draftを破棄する。 */
async function rejectInactiveFinalization(
  deps: FinalizeReceiptAnalysisDeps,
  args: FinalizeReceiptAnalysisArgs,
  job: ReceiptAnalysisJobRecord,
  draftGroupMismatch: boolean,
) {
  if (job.draftId !== args.newDraftId && !draftGroupMismatch)
    await deps.store.deleteDraftAndItems(args.newDraftId, job.groupId);
  return { applied: false };
}

/** 期待したdraftが変更済みならjobを現在のdraft状態へ復元する。 */
async function resolveChangedExpectedDraft(
  deps: FinalizeReceiptAnalysisDeps,
  args: FinalizeReceiptAnalysisArgs,
  job: ReceiptAnalysisJobRecord,
  draftGroupMismatch: boolean,
  now: number,
): Promise<{ applied: boolean; reason?: "draft_changed" } | null> {
  if (args.expectedDraftId === null || args.expectedDraftUpdatedAt === undefined) return null;
  const currentDraft = await deps.store.getDraft(args.expectedDraftId);
  if (currentDraft && currentDraft.updatedAt === args.expectedDraftUpdatedAt) return null;

  if (!draftGroupMismatch) await deps.store.deleteDraftAndItems(args.newDraftId, job.groupId);
  if (!currentDraft) {
    await deps.store.clearJobFields(args.jobId, {
      status: "cancelled",
      clearDraftId: true,
      clearError: true,
      updatedAt: now,
    });
    return { applied: false, reason: "draft_changed" };
  }
  const restoredStatus: ReceiptAnalysisJobStatus =
    currentDraft.status === "ready" ||
    currentDraft.status === "needs_review" ||
    currentDraft.status === "failed"
      ? currentDraft.status
      : "cancelled";
  await deps.store.clearJobFields(args.jobId, {
    status: restoredStatus,
    ...(restoredStatus === "cancelled"
      ? { clearDraftId: true }
      : { draftId: args.expectedDraftId }),
    clearError: true,
    updatedAt: now,
  });
  await scheduleAiReviewNotificationIfNeeded(deps, job.batchId, restoredStatus);
  return { applied: false, reason: "draft_changed" };
}

/** group境界を越えたdraftを採用せず、jobを境界エラーで失敗させる。 */
async function failGroupMismatchedFinalization(
  deps: FinalizeReceiptAnalysisDeps,
  args: FinalizeReceiptAnalysisArgs,
  job: ReceiptAnalysisJobRecord,
  now: number,
) {
  await deps.store.clearJobFields(args.jobId, {
    status: "failed",
    error: RECEIPT_ANALYSIS_GROUP_SCOPE_ERROR,
    updatedAt: now,
  });
  await scheduleAiReviewNotificationIfNeeded(deps, job.batchId, "failed", now);
  return { applied: true };
}

/** 受理した解析結果をjobへ反映し、置き換わった旧draftを削除する。 */
async function applyFinalAnalysisStatus(
  deps: FinalizeReceiptAnalysisDeps,
  args: FinalizeReceiptAnalysisArgs,
  job: ReceiptAnalysisJobRecord,
  now: number,
) {
  if (args.status === "failed" && args.expectedDraftId !== null) {
    await deps.store.deleteDraftAndItems(args.newDraftId, job.groupId);
    await deps.store.clearJobFields(args.jobId, {
      status: args.status,
      ...(args.error === undefined ? { clearError: true } : { error: args.error }),
      updatedAt: now,
    });
  } else {
    await deps.store.clearJobFields(args.jobId, {
      status: args.status,
      draftId: args.newDraftId,
      ...(args.error === undefined ? { clearError: true } : { error: args.error }),
      updatedAt: now,
    });
  }
  if (
    args.status !== "failed" &&
    args.expectedDraftId !== null &&
    args.expectedDraftId !== args.newDraftId
  ) {
    await deps.store.deleteDraftAndItems(args.expectedDraftId, job.groupId);
  }
  await scheduleAiReviewNotificationIfNeeded(deps, job.batchId, args.status);
  return { applied: true };
}

/** 実行中jobへ遅れて届いた解析結果を、現在状態とgroup境界を確認して確定する。 */
export async function finalizeReceiptAnalysisAttempt(
  deps: FinalizeReceiptAnalysisDeps,
  args: FinalizeReceiptAnalysisArgs,
  now = Date.now(),
): Promise<{ applied: boolean; reason?: "draft_changed" }> {
  const job = await deps.store.getJob(args.jobId);
  if (!job) return cleanupFinalizationWithoutJob(deps, args);
  if (args.groupId !== undefined && job.groupId !== args.groupId)
    throw new ReceiptAnalysisJobDomainError("Job not found");

  // job の group と異なる group に保存された draft は採用せず、実際の保存先 group で削除する
  const newDraft = await deps.store.getDraft(args.newDraftId);
  const draftGroupMismatch = newDraft !== null && newDraft.groupId !== job.groupId;
  if (draftGroupMismatch) {
    await deps.store.deleteDraftAndItems(args.newDraftId, newDraft.groupId);
  }

  const isStale = (job.draftId ?? null) !== args.expectedDraftId;
  // 完了の書き込みを受理するのは実行中の attempt のみ。回復で failed に確定した job や、
  // cancel・別 attempt で既に終端へ進んだ job への遅着は、届いた新規 draft を破棄して
  // 現在の状態を維持する
  if (job.status !== "running" || isStale) {
    return rejectInactiveFinalization(deps, args, job, draftGroupMismatch);
  }

  const changedDraftResult = await resolveChangedExpectedDraft(
    deps,
    args,
    job,
    draftGroupMismatch,
    now,
  );
  if (changedDraftResult) return changedDraftResult;
  if (draftGroupMismatch) return failGroupMismatchedFinalization(deps, args, job, now);
  return applyFinalAnalysisStatus(deps, args, job, now);
}

/**
 * job の終端確定後に batch の processedCount と status を job の実状態から再計算する。
 * 増分計上ではなく終端 job の件数を数え直す方式にすることで、計上済みかどうかを
 * ジョブへ記録せずに済み、デプロイ前の既存データ（計上済みだが記録を持たない job）でも
 * 2重計上しない。batch 内の job は作成上限で束縛されているため読み出しは bounded。
 * processedCount は既存の表示契約に合わせて単調増加だけを許し、
 * 終端済みの batch status は再試行中の再計算で待ち状態へ戻さない。
 */
export async function recomputeReceiptAnalysisBatchProgress(
  store: ReceiptAnalysisStore,
  batchId: string,
  now = Date.now(),
): Promise<void> {
  const batch = await store.getBatch(batchId);
  if (!batch) return;
  const jobs = await store.listJobsByBatch(batchId);
  const terminalCount = jobs.filter((job) => isTerminalImageJobStatus(job.status)).length;
  const processedCount = Math.max(terminalCount, batch.processedCount);
  const finalStatus = resolveReceiptAnalysisBatchStatus(processedCount, batch.totalCount, jobs);
  const batchFinished =
    batch.status === "completed" ||
    batch.status === "partially_failed" ||
    batch.status === "failed";
  await store.patchBatch(batchId, {
    processedCount,
    status: finalStatus ?? (batchFinished ? batch.status : "running"),
    updatedAt: now,
  });
}

type RecoverStaleReceiptAnalysisDeps = {
  store: ReceiptAnalysisStore;
  scheduler: ReceiptAnalysisScheduler;
};

/** 回収対象の古い running / queued jobを重複なく時系列順で返す。 */
async function listStaleReceiptAnalysisJobs(deps: RecoverStaleReceiptAnalysisDeps, cutoff: number) {
  const jobsById = new Map<string, ReceiptAnalysisJobRecord>();
  for (const status of ACTIVE_RECEIPT_ANALYSIS_JOB_STATUSES) {
    for (const job of await deps.store.listJobsByStatusUpdatedBefore(
      status,
      cutoff,
      RECEIPT_ANALYSIS_STALE_RECOVERY_BATCH_SIZE,
    )) {
      jobsById.set(job.id, job);
    }
  }
  return [...jobsById.values()]
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .slice(0, RECEIPT_ANALYSIS_STALE_RECOVERY_BATCH_SIZE);
}

/** 初回解析の古いjobに紐づける失敗draftを作成する。 */
async function insertStaleJobFailureDraft(
  deps: RecoverStaleReceiptAnalysisDeps,
  job: ReceiptAnalysisJobRecord,
) {
  if (job.draftId !== undefined) return undefined;
  const batch = await deps.store.getBatch(job.batchId);
  return deps.store.insertFailedAnalysisDraft({
    groupId: job.groupId,
    ...(batch?.createdByUserId === undefined ? {} : { createdByUserId: batch.createdByUserId }),
    imageFileName: job.fileName,
    warning: RECEIPT_ANALYSIS_STALE_JOB_ERROR,
  });
}

/** 古いjobを通常の解析失敗と同じ終端へ遷移させる。 */
async function failStaleReceiptAnalysisJob(
  deps: RecoverStaleReceiptAnalysisDeps,
  job: ReceiptAnalysisJobRecord,
  newDraftId: string | undefined,
  now: number,
) {
  return updateReceiptAnalysisJobStatus(
    deps,
    {
      jobId: job.id,
      status: "failed",
      error: RECEIPT_ANALYSIS_STALE_JOB_ERROR,
      ...(newDraftId === undefined ? {} : { draftId: newDraftId }),
      expectedDraftId: job.draftId ?? null,
    },
    now,
  );
}

/** 古いjob1件を失敗終端へ回収できたか返す。 */
async function recoverStaleReceiptAnalysisJob(
  deps: RecoverStaleReceiptAnalysisDeps,
  job: ReceiptAnalysisJobRecord,
  cutoff: number,
  now: number,
) {
  if (!isActiveReceiptAnalysisJobStatus(job.status) || job.updatedAt >= cutoff) return false;
  // 通常の解析失敗と同じ最終状態にする。初回解析（draftId なし）は失敗 draft を作って
  // job に紐づけ、再解析（draftId あり）は既存 draft をそのまま維持する
  const newDraftId = await insertStaleJobFailureDraft(deps, job);
  const result = await failStaleReceiptAnalysisJob(deps, job, newDraftId, now);
  if (!result.applied) {
    if (newDraftId !== undefined) {
      await deps.store.deleteDraftAndItems(newDraftId, job.groupId);
    }
    return false;
  }
  return true;
}

/** 回収済みjobを含むbatchの進捗を1回ずつ再計算する。 */
async function recomputeRecoveredBatchProgress(
  deps: RecoverStaleReceiptAnalysisDeps,
  recoveredBatchIds: Set<string>,
  now: number,
) {
  // 回復で終端が適用されたバッチを、同じ mutation の中でバッチごと1回だけ再計算する。
  // 上限拒否や cancel と混在するバッチが running に残らないようにする。
  for (const batchId of recoveredBatchIds) {
    await recomputeReceiptAnalysisBatchProgress(deps.store, batchId, now);
  }
}

/** 停止した画像解析jobを失敗終端へ回収する。 */
export async function recoverStaleReceiptAnalysisJobs(
  deps: RecoverStaleReceiptAnalysisDeps,
  now = Date.now(),
): Promise<{ recoveredCount: number }> {
  const cutoff = now - RECEIPT_ANALYSIS_STALE_JOB_MS;
  const staleJobs = await listStaleReceiptAnalysisJobs(deps, cutoff);
  let recoveredCount = 0;
  const recoveredBatchIds = new Set<string>();
  for (const job of staleJobs) {
    if (!(await recoverStaleReceiptAnalysisJob(deps, job, cutoff, now))) continue;
    recoveredCount += 1;
    recoveredBatchIds.add(job.batchId);
  }
  await recomputeRecoveredBatchProgress(deps, recoveredBatchIds, now);
  return { recoveredCount };
}

export async function deleteReceiptAnalysisDataByUserBatch(
  store: ReceiptAnalysisStore,
  args: { groupId: string; userId: string; limit?: number },
): Promise<{ deletedBatchCount: number; deletedJobCount: number; hasMore: boolean }> {
  const limit = clampReceiptAnalysisCleanupLimit(args.limit);
  const batches = await store.takeBatchesByGroupAndUser(args.groupId, args.userId, limit);
  let deletedBatchCount = 0;
  let deletedJobCount = 0;
  let retainedBatch = false;
  for (const batch of batches) {
    const jobs = await store.listJobsByBatch(batch.id, 100);
    for (const job of jobs) {
      await store.deleteJob(job.id);
      deletedJobCount += 1;
    }
    if (jobs.length === 100) {
      retainedBatch = true;
      continue;
    }
    await store.deleteBatch(batch.id);
    deletedBatchCount += 1;
  }
  return {
    deletedBatchCount,
    deletedJobCount,
    hasMore: retainedBatch || batches.length === limit,
  };
}
