import type { ReceiptAnalysisActionRunner } from "../../domain/receiptAnalysisJobs/actionRunner";
import { RECEIPT_ANALYSIS_DAILY_LIMIT_ERROR } from "../../domain/receiptAnalysisJobs/dailyUsage";
import {
  canAnalyzeReceiptAnalysisJob,
  ReceiptAnalysisJobDomainError,
} from "../../domain/receiptAnalysisJobs/rules";
import { assertValidImageDataUrl } from "../../domain/receiptImageExtraction/rules";

type AnalysisDraftOutcome = Awaited<ReturnType<ReceiptAnalysisActionRunner["analyzeImage"]>>;

/** 実行主体のgroupと解析対象jobを検証して返す。 */
async function loadAnalyzableJob(runner: ReceiptAnalysisActionRunner, jobId: string) {
  await runner.assertConsent();
  const group = await runner.getMyGroup();
  if (!group) throw new ReceiptAnalysisJobDomainError("グループを選択してください");
  const job = await runner.getJob(jobId);
  if (job.groupId !== group.id) throw new ReceiptAnalysisJobDomainError("Job not found");
  // 有料解析の前に job の状態を確認する。upload/retry 経路では必ず queued になっており、
  // それ以外の重複・遅延呼び出しは解析せず終了する（クライアントへエラーは返さない）。
  if (!canAnalyzeReceiptAnalysisJob(job.status)) return null;
  return { group, job };
}

/** retry対象の既存draftに保存されたユーザー上書きを読み込む。 */
async function loadPreservedOverrideForRetry(
  runner: ReceiptAnalysisActionRunner,
  job: Awaited<ReturnType<ReceiptAnalysisActionRunner["getJob"]>>,
  groupId: string,
) {
  return job.draftId ? runner.loadPreservedUserOverride(job.draftId, groupId) : null;
}

/** 解析attemptを開始し、開始できない場合は呼び出し側で終了すべきか返す。 */
async function startAnalysisAttempt(
  runner: ReceiptAnalysisActionRunner,
  job: Awaited<ReturnType<ReceiptAnalysisActionRunner["getJob"]>>,
): Promise<boolean> {
  const startResult = await runner.startAttempt(job.id, job.draftId ?? null);
  if (startResult?.applied !== false) return true;
  // 日次上限による終端は mutation 側で job を確定済み。ここで throw しても rollback せず、
  // retry 経路では既存のエラー表示に翌日の案内が届く。upload 経路では個別の action エラーは
  // 表示しない設計なので、失敗下書きのヒント（既存の表示モデル）が案内を担う。
  if (startResult.denialReason === "daily_limit") {
    throw new ReceiptAnalysisJobDomainError(RECEIPT_ANALYSIS_DAILY_LIMIT_ERROR);
  }
  return false;
}

/** 画像解析を実行し、例外時は失敗draftへ変換する。 */
async function executeImageAnalysis(args: {
  runner: ReceiptAnalysisActionRunner;
  job: Awaited<ReturnType<ReceiptAnalysisActionRunner["getJob"]>>;
  imageDataUrl: string;
  preserved: Awaited<ReturnType<ReceiptAnalysisActionRunner["loadPreservedUserOverride"]>>;
}): Promise<{ draft: AnalysisDraftOutcome; jobFailed: boolean }> {
  const { runner, job, imageDataUrl, preserved } = args;
  try {
    const draft = await runner.analyzeImage({
      groupId: job.groupId,
      imageDataUrl,
      imageFileName: job.fileName,
      telemetryId: job.id,
      ...(preserved?.value === undefined ? {} : { preservedUserOverride: preserved.value }),
    });
    return { draft, jobFailed: draft.status === "failed" };
  } catch (error) {
    return {
      draft: await runner.createFailureDraft(job.id, job.fileName, error, job.groupId),
      jobFailed: true,
    };
  }
}

/** 解析結果でjobを終端確定し、確定できた場合だけbatch進捗を再計算する。 */
async function finalizeImageAnalysis(args: {
  runner: ReceiptAnalysisActionRunner;
  job: Awaited<ReturnType<ReceiptAnalysisActionRunner["getJob"]>>;
  draft: AnalysisDraftOutcome;
  jobFailed: boolean;
  preserved: Awaited<ReturnType<ReceiptAnalysisActionRunner["loadPreservedUserOverride"]>>;
}): Promise<void> {
  const { runner, job, draft, jobFailed, preserved } = args;
  const finalization = await runner.finalizeAttempt({
    jobId: job.id,
    groupId: job.groupId,
    expectedDraftId: job.draftId ?? null,
    ...(preserved === null ? {} : { expectedDraftUpdatedAt: preserved.draftUpdatedAt }),
    newDraftId: draft.id,
    status: jobFailed ? "failed" : draft.status,
    ...(jobFailed ? { error: draft.warnings?.[0] ?? "画像解析に失敗しました" } : {}),
  });
  if (finalization?.applied === false) return;
  // 終端確定ごとに batch の進捗を job の実状態から再計算する。増分計上ではないので
  // 再試行の重複計上も、停止回復を経た再試行の未計上も起きない。
  await runner.recomputeBatchProgress(job.batchId);
}

/** レシート画像jobを解析して終端確定する。 */
export async function analyzeReceiptImageJob(
  runner: ReceiptAnalysisActionRunner,
  args: { jobId: string; imageDataUrl: string },
): Promise<void> {
  const target = await loadAnalyzableJob(runner, args.jobId);
  if (!target) return;
  assertValidImageDataUrl(args.imageDataUrl);
  const { group, job } = target;
  const preserved = await loadPreservedOverrideForRetry(runner, job, group.id);
  if (!(await startAnalysisAttempt(runner, job))) return;

  await runner.waitForMockExtractor();
  const { draft, jobFailed } = await executeImageAnalysis({
    runner,
    job,
    imageDataUrl: args.imageDataUrl,
    preserved,
  });
  await finalizeImageAnalysis({ runner, job, draft, jobFailed, preserved });
}

export async function checkReceiptAiReviewRequired(
  runner: ReceiptAnalysisActionRunner,
  batchId: string,
): Promise<void> {
  const batch = await runner.getBatch(batchId);
  if (!batch?.createdByUserId) return;
  // 確認待ちの下書きの数は、通知を積む mutation の中で数える。ここで数えて渡すと、
  // 数えた後・積む前に利用者が下書きを確認したときに、古い件数で通知してしまう。
  await runner.enqueueAiReviewRequiredNotifications({
    batchId,
    userId: batch.createdByUserId,
  });
}
