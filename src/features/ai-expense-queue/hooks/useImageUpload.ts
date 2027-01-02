import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useRef, useState, type ChangeEvent, type Dispatch, type SetStateAction } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  MAX_RECEIPT_ANALYSIS_BATCH_FILES,
  RECEIPT_ANALYSIS_BATCH_FILE_LIMIT_ERROR,
} from "../../../../lib/domain/receiptAnalysisJobs/rules";
import { getImageFileErrorMessage, resizeImageFileToDataUrl } from "../../../utils/imageDataUrl";
import { getConvexErrorMessage } from "../../auth";
import type { AiExpenseUploadBatch } from "../types/types";

const UPLOAD_FAILED_MESSAGE = "画像の追加に失敗しました。もう一度お試しください。";

type CreatedUploadJob = { _id: Id<"receiptAnalysisImageJobs"> };
type ConsentSaveStatus = "idle" | "saving";
type CreateBatchResult = {
  batch: { _id: Id<"receiptAnalysisBatches"> };
  jobs: CreatedUploadJob[];
};
type CreateBatchMutation = (args: { fileNames: string[] }) => Promise<CreateBatchResult | null>;
type AnalyzeImageJobAction = (args: {
  jobId: Id<"receiptAnalysisImageJobs">;
  imageDataUrl: string;
}) => Promise<unknown>;

/** 作成済みbatchをセッション履歴へ追加する。 */
function addCreatedBatchToSession(
  current: AiExpenseUploadBatch[],
  result: CreateBatchResult,
  files: File[],
) {
  return [
    ...current,
    {
      batchId: result.batch._id,
      fileNames: files.map((file) => file.name),
      jobIds: result.jobs.map((job) => job._id),
    },
  ];
}

/** 作成済みjobごとの画像data URLを pending map へ追加する。 */
function addPendingImageDataUrls(
  current: Map<string, string>,
  result: CreateBatchResult,
  fileDataUrls: string[],
) {
  const nextPending = new Map(current);
  for (let i = 0; i < result.jobs.length; i++) {
    nextPending.set(result.jobs[i]._id, fileDataUrls[i]);
  }
  return nextPending;
}

/** 作成済みjobの画像解析を並列で開始する。 */
function startImageAnalysisJobs(
  analyzeImageJob: AnalyzeImageJobAction,
  result: CreateBatchResult,
  fileDataUrls: string[],
) {
  for (let i = 0; i < result.jobs.length; i++) {
    analyzeImageJob({ jobId: result.jobs[i]._id, imageDataUrl: fileDataUrls[i] }).catch(() => {
      // バッチの購読で失敗状態を表示するため、ここでは個別のエラーを表示しない。
    });
  }
}

/** 画像ファイルをbatch登録し、解析開始まで進める。 */
async function processImageFiles({
  files,
  createBatch,
  analyzeImageJob,
  setSessionBatches,
  setPendingImageDataUrls,
  setAutoReviewJobId,
  setUploadError,
}: {
  files: File[];
  createBatch: CreateBatchMutation;
  analyzeImageJob: AnalyzeImageJobAction;
  setSessionBatches: Dispatch<SetStateAction<AiExpenseUploadBatch[]>>;
  setPendingImageDataUrls: Dispatch<SetStateAction<Map<string, string>>>;
  setAutoReviewJobId: Dispatch<SetStateAction<string | null>>;
  setUploadError: Dispatch<SetStateAction<string>>;
}) {
  const fileDataUrls: string[] = [];
  try {
    // 並列にデコードすると選択枚数ぶんの画像が同時にメモリへ載るため、1枚ずつ順に読む。
    for (const file of files) {
      fileDataUrls.push(await resizeImageFileToDataUrl(file));
    }
  } catch (err) {
    setUploadError(getImageFileErrorMessage(err));
    return false;
  }

  const result = await createBatch({ fileNames: files.map((f) => f.name) });
  if (!result) {
    setUploadError(UPLOAD_FAILED_MESSAGE);
    return false;
  }

  setSessionBatches((current) => addCreatedBatchToSession(current, result, files));
  setPendingImageDataUrls((current) => addPendingImageDataUrls(current, result, fileDataUrls));
  setAutoReviewJobId(result.jobs.length === 1 ? result.jobs[0]._id : null);
  startImageAnalysisJobs(analyzeImageJob, result, fileDataUrls);
  return true;
}

/** 選択された画像ファイルを同意状態に応じて処理する。 */
async function handleSelectedFiles({
  event,
  hasAcceptedConsent,
  processFiles,
  setPendingConsentFiles,
  setUploadError,
}: {
  event: ChangeEvent<HTMLInputElement>;
  hasAcceptedConsent: boolean;
  processFiles: (files: File[]) => Promise<void>;
  setPendingConsentFiles: Dispatch<SetStateAction<File[] | null>>;
  setUploadError: Dispatch<SetStateAction<string>>;
}) {
  const input = event.currentTarget;
  const files = Array.from(input.files ?? []);
  if (files.length === 0) {
    return;
  }
  // 前回の選択で出したエラーは、新しい選択の判定の前に消す。
  setUploadError("");

  try {
    // 件数の判定はデコードより前に行い、上限超過では画像を1枚も読まない。
    if (files.length > MAX_RECEIPT_ANALYSIS_BATCH_FILES) {
      setUploadError(RECEIPT_ANALYSIS_BATCH_FILE_LIMIT_ERROR);
      return;
    }
    if (!hasAcceptedConsent) {
      setPendingConsentFiles(files);
      return;
    }

    await processFiles(files);
  } catch (err) {
    setUploadError(getConvexErrorMessage(err, UPLOAD_FAILED_MESSAGE));
  } finally {
    input.value = "";
  }
}

/** 外部API同意を保存し、保留中の画像処理を再開する。 */
async function acceptConsentAndProcessFiles({
  pendingConsentFiles,
  consentStatus,
  acceptConsent,
  processFiles,
  setPendingConsentFiles,
  setConsentStatus,
  setUploadError,
}: {
  pendingConsentFiles: File[] | null;
  consentStatus: ConsentSaveStatus;
  acceptConsent: () => Promise<unknown>;
  processFiles: (files: File[]) => Promise<void>;
  setPendingConsentFiles: Dispatch<SetStateAction<File[] | null>>;
  setConsentStatus: Dispatch<SetStateAction<ConsentSaveStatus>>;
  setUploadError: Dispatch<SetStateAction<string>>;
}) {
  if (!pendingConsentFiles || consentStatus === "saving") {
    return;
  }

  setConsentStatus("saving");
  setUploadError("");
  try {
    try {
      await acceptConsent();
    } catch (err) {
      setUploadError(
        getConvexErrorMessage(err, "同意状態を保存できませんでした。手入力をお試しください。"),
      );
      return;
    }
    const files = pendingConsentFiles;
    setPendingConsentFiles(null);
    await processFiles(files);
  } catch (err) {
    setUploadError(getConvexErrorMessage(err, UPLOAD_FAILED_MESSAGE));
  } finally {
    setConsentStatus("idle");
  }
}

/** セッション履歴からjob1件を取り除く。 */
function removeJobFromSessionBatches(current: AiExpenseUploadBatch[], jobId: string) {
  return current
    .map((batch) => {
      const removedIndex = batch.jobIds.indexOf(jobId);
      if (removedIndex === -1) {
        return batch;
      }
      return {
        ...batch,
        fileNames: batch.fileNames.filter((_, index) => index !== removedIndex),
        jobIds: batch.jobIds.filter((id) => id !== jobId),
      };
    })
    .filter((batch) => batch.jobIds.length > 0);
}

/** pending画像mapからjob1件を取り除く。 */
function removePendingImageDataUrl(current: Map<string, string>, jobId: string) {
  if (!current.has(jobId)) {
    return current;
  }
  const next = new Map(current);
  next.delete(jobId);
  return next;
}

/** 画像選択・外部API同意・アップロードbatchのセッション状態を束ねる。 */
export function useImageUpload() {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [pendingImageDataUrls, setPendingImageDataUrls] = useState<Map<string, string>>(new Map());
  const [sessionBatches, setSessionBatches] = useState<AiExpenseUploadBatch[]>([]);
  const [pendingConsentFiles, setPendingConsentFiles] = useState<File[] | null>(null);
  const [consentStatus, setConsentStatus] = useState<ConsentSaveStatus>("idle");
  const [uploadError, setUploadError] = useState("");
  const [autoReviewJobId, setAutoReviewJobId] = useState<string | null>(null);
  const [imageUploadVersion, setImageUploadVersion] = useState(0);

  const createBatch = useMutation(api.receiptAnalysisJobs.mutations.createBatch);
  const analyzeImageJob = useAction(api.receiptAnalysisJobs.actions.analyzeImageJob);
  const acceptReceiptImageExternalApiConsent = useMutation(
    api.users.mutations.acceptReceiptImageExternalApiConsent,
  );
  const receiptImageConsent = useQuery(api.users.queries.getReceiptImageConsent);

  const processFiles = async (files: File[]) => {
    const uploaded = await processImageFiles({
      files,
      createBatch,
      analyzeImageJob,
      setSessionBatches,
      setPendingImageDataUrls,
      setAutoReviewJobId,
      setUploadError,
    });
    if (uploaded) {
      setImageUploadVersion((current) => current + 1);
    }
  };

  const handleFilesSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    await handleSelectedFiles({
      event,
      hasAcceptedConsent: receiptImageConsent?.hasAcceptedExternalApiConsent === true,
      processFiles,
      setPendingConsentFiles,
      setUploadError,
    });
  };

  const handleAcceptConsent = async () => {
    await acceptConsentAndProcessFiles({
      pendingConsentFiles,
      consentStatus,
      acceptConsent: () => acceptReceiptImageExternalApiConsent(),
      processFiles,
      setPendingConsentFiles,
      setConsentStatus,
      setUploadError,
    });
  };

  const handleDeclineConsent = () => {
    setPendingConsentFiles(null);
  };

  const removeSessionJob = (jobId: string) => {
    setSessionBatches((current) => removeJobFromSessionBatches(current, jobId));
    setPendingImageDataUrls((current) => removePendingImageDataUrl(current, jobId));
  };

  return {
    cameraInputRef,
    consentIsLoading: receiptImageConsent === undefined,
    consentDialogOpen: pendingConsentFiles !== null,
    consentStatus,
    inputRef,
    imageUploadVersion,
    pendingImageDataUrls,
    sessionBatches,
    autoReviewJobId,
    uploadError,
    setPendingImageDataUrls,
    setUploadError,
    setAutoReviewJobId,
    removeSessionJob,
    handleAcceptConsent,
    handleDeclineConsent,
    handleFilesSelected,
  };
}
