import { getDraftItemWindowErrorMessage } from "../../receipt-review/utils/draftItemWindowError";
import { api } from "../../../../convex/_generated/api";
import { useRef, useState, type ChangeEvent } from "react";
import { useAction, useMutation } from "convex/react";
import type { Doc } from "../../../../convex/_generated/dataModel";
import { getImageFileErrorMessage, resizeImageFileToDataUrl } from "../../../utils/imageDataUrl";
import { getConvexErrorMessage } from "../../auth";

type RetryJob = Doc<"receiptAnalysisImageJobs">;
type RetryBatchIdsSetter = React.Dispatch<React.SetStateAction<string[]>>;
type PendingImageDataUrlsSetter = React.Dispatch<React.SetStateAction<Map<string, string>>>;

/** 再試行対象batchを未登録のときだけ追記する。 */
function addRetryBatchId(setRetryBatchIds: RetryBatchIdsSetter, batchId: string) {
  setRetryBatchIds((current) => (current.includes(batchId) ? current : [...current, batchId]));
}

/** 再試行に使う画像データをjob単位で保持する。 */
function storePendingRetryImage(
  setPendingImageDataUrls: PendingImageDataUrlsSetter,
  jobId: string,
  imageDataUrl: string,
) {
  setPendingImageDataUrls((current) => {
    const next = new Map(current);
    next.set(jobId, imageDataUrl);
    return next;
  });
}

const RETRY_FAILED_MESSAGE = "再試行に失敗しました";

/** 再試行の受付で失敗した理由を表示用の短文へ変換する。 */
function resolveRetryRequestErrorMessage(err: unknown) {
  return getDraftItemWindowErrorMessage(err) ?? getConvexErrorMessage(err, RETRY_FAILED_MESSAGE);
}

/**
 * 画像解析の失敗を表示用の短文へ変換する。
 * 解析のエラーは日本語でも外部APIや設定の内部情報を含むため、表示を許可した文言以外は出さない。
 */
function resolveRetryAnalysisErrorMessage(err: unknown) {
  return getDraftItemWindowErrorMessage(err) ?? RETRY_FAILED_MESSAGE;
}

/** 再試行状態と選択中jobを保持する。 */
function useRetryState() {
  const [retryBatchIds, setRetryBatchIds] = useState<string[]>([]);
  const retryInputRef = useRef<HTMLInputElement>(null);
  const [retryError, setRetryError] = useState("");
  const [retryingItemId, setRetryingItemId] = useState<string | null>(null);
  const [pendingRetryJob, setPendingRetryJob] = useState<RetryJob | null>(null);
  return {
    pendingRetryJob,
    retryBatchIds,
    retryError,
    retryInputRef,
    retryingItemId,
    setPendingRetryJob,
    setRetryBatchIds,
    setRetryError,
    setRetryingItemId,
  };
}

/** 画像jobの再試行mutationと解析actionを実行する。 */
function useRetryExecution({
  analyzeImageJob,
  retryImageJob,
  setPendingImageDataUrls,
  setRetryBatchIds,
  setRetryError,
  setRetryingItemId,
}: {
  analyzeImageJob: (args: { jobId: RetryJob["_id"]; imageDataUrl: string }) => Promise<unknown>;
  retryImageJob: (args: { jobId: RetryJob["_id"] }) => Promise<unknown>;
  setPendingImageDataUrls: PendingImageDataUrlsSetter;
  setRetryBatchIds: RetryBatchIdsSetter;
  setRetryError: (error: string) => void;
  setRetryingItemId: (itemId: string | null) => void;
}) {
  const runRetry = async (job: RetryJob, imageDataUrl: string) => {
    setRetryError("");
    addRetryBatchId(setRetryBatchIds, job.batchId);
    setRetryingItemId(job.draftId ?? null);
    storePendingRetryImage(setPendingImageDataUrls, job._id, imageDataUrl);
    try {
      try {
        await retryImageJob({ jobId: job._id });
      } catch (err) {
        setRetryError(resolveRetryRequestErrorMessage(err));
        return;
      }
      await analyzeImageJob({ jobId: job._id, imageDataUrl });
    } catch (err) {
      setRetryError(resolveRetryAnalysisErrorMessage(err));
    } finally {
      setRetryingItemId(null);
    }
  };
  return { runRetry };
}

/** draftIdから対応する画像jobを探す。 */
function findRetryImageJob(jobs: RetryJob[] | undefined, draftId: string) {
  return jobs?.find((job) => job.draftId === draftId);
}

/** 画像再選択が必要なjobを保持してfile inputを開く。 */
function requestRetryImageSelection({
  job,
  retryInputRef,
  setPendingRetryJob,
}: {
  job: RetryJob;
  retryInputRef: React.RefObject<HTMLInputElement | null>;
  setPendingRetryJob: (job: RetryJob | null) => void;
}) {
  setPendingRetryJob(job);
  retryInputRef.current?.click();
}

/** 再試行・再解析・画像再選択の操作を組み立てる。 */
function useRetryActions({
  pendingImageDataUrls,
  pendingRetryJob,
  retryInputRef,
  runRetry,
  setPendingRetryJob,
  setRetryError,
}: {
  pendingImageDataUrls: Map<string, string>;
  pendingRetryJob: RetryJob | null;
  retryInputRef: React.RefObject<HTMLInputElement | null>;
  runRetry: (job: RetryJob, imageDataUrl: string) => Promise<void>;
  setPendingRetryJob: (job: RetryJob | null) => void;
  setRetryError: (error: string) => void;
}) {
  const handleRetry = async (draftId: string, jobs: RetryJob[] | undefined) => {
    setRetryError("");
    const job = findRetryImageJob(jobs, draftId);
    if (!job) {
      setRetryError("再試行対象の画像ジョブが見つかりません");
      return;
    }
    requestRetryImageSelection({ job, retryInputRef, setPendingRetryJob });
  };

  const handleReanalyze = async (draftId: string, jobs: RetryJob[] | undefined) => {
    setRetryError("");
    const job = findRetryImageJob(jobs, draftId);
    if (!job) {
      setRetryError("再解析対象の画像ジョブが見つかりません");
      return;
    }
    const imageDataUrl = pendingImageDataUrls.get(job._id);
    if (!imageDataUrl) {
      requestRetryImageSelection({ job, retryInputRef, setPendingRetryJob });
      return;
    }
    await runRetry(job, imageDataUrl);
  };

  const handleRetryFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const job = pendingRetryJob;
    event.target.value = "";
    setPendingRetryJob(null);
    if (!file || !job) {
      return;
    }
    try {
      const imageDataUrl = await resizeImageFileToDataUrl(file);
      await runRetry(job, imageDataUrl);
    } catch (err) {
      setRetryError(getImageFileErrorMessage(err));
    }
  };

  return { handleReanalyze, handleRetry, handleRetryFileSelected };
}

/** AI支出キュー明細の再試行と再解析を管理する。 */
export function useRetry({
  pendingImageDataUrls,
  setPendingImageDataUrls,
}: {
  pendingImageDataUrls: Map<string, string>;
  setPendingImageDataUrls: PendingImageDataUrlsSetter;
}) {
  const state = useRetryState();
  const retryImageJob = useMutation(api.receiptAnalysisJobs.mutations.retryImageJob);
  const analyzeImageJob = useAction(api.receiptAnalysisJobs.actions.analyzeImageJob);
  const { runRetry } = useRetryExecution({
    analyzeImageJob,
    retryImageJob,
    setPendingImageDataUrls,
    setRetryBatchIds: state.setRetryBatchIds,
    setRetryError: state.setRetryError,
    setRetryingItemId: state.setRetryingItemId,
  });
  const actions = useRetryActions({
    pendingImageDataUrls,
    pendingRetryJob: state.pendingRetryJob,
    retryInputRef: state.retryInputRef,
    runRetry,
    setPendingRetryJob: state.setPendingRetryJob,
    setRetryError: state.setRetryError,
  });

  return {
    retryBatchIds: state.retryBatchIds,
    retryError: state.retryError,
    retryInputRef: state.retryInputRef,
    retryingItemId: state.retryingItemId,
    pendingRetryJob: state.pendingRetryJob,
    setRetryError: state.setRetryError,
    setPendingRetryJob: state.setPendingRetryJob,
    ...actions,
  };
}
