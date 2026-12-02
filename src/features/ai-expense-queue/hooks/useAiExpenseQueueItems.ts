import { useMemo } from "react";
import type { Doc } from "../../../../convex/_generated/dataModel";
import { getImageCaptureFailureHint } from "../../../../lib/domain/aiExpenseDrafts/failure";
import { getSectionKey } from "../../receipt-review/components/labels";
import { mapDraftToQueueItem } from "../../receipt-review/utils/mappers";
import type {
  AiExpenseQueueCategory,
  AiExpenseQueueDraftSource,
  AiExpenseQueueItem,
} from "../../../types/aiExpenseQueue";
import type { AiExpenseUploadBatch } from "../types/types";

type JobByDraftId = Map<string, Doc<"receiptAnalysisImageJobs">>;

type DraftLists = {
  readyDrafts: AiExpenseQueueDraftSource[] | undefined;
  needsReviewDrafts: AiExpenseQueueDraftSource[] | undefined;
  failedDrafts: AiExpenseQueueDraftSource[] | undefined;
  registeredDrafts: AiExpenseQueueDraftSource[] | undefined;
};

/** 解析中ジョブをキュー表示用の明細へ変換する。 */
function useProcessingQueueItems(
  activeJobs: Doc<"receiptAnalysisImageJobs">[] | undefined,
  pendingImageDataUrls: Map<string, string>,
) {
  return useMemo(() => {
    return (activeJobs ?? [])
      .filter((job) => job.status === "queued" || job.status === "running")
      .map((job): AiExpenseQueueItem => ({
        id: job._id,
        fileName: job.fileName,
        jobId: job._id,
        batchId: job.batchId,
        previewImageDataUrl: pendingImageDataUrls.get(job._id),
        status: job.status === "queued" ? "queued" : "analyzing",
        documentType: "unknown",
      }));
  }, [activeJobs, pendingImageDataUrls]);
}

/** 初期表示の明細へ、セッション中のジョブ情報と失敗ヒントを補う。 */
function useInitialItemsWithSessionData(
  initialItems: AiExpenseQueueItem[] | undefined,
  jobByDraftId: JobByDraftId,
  pendingImageDataUrls: Map<string, string>,
) {
  return useMemo(
    () =>
      initialItems?.map((item) => {
        const job = jobByDraftId.get(item.id);
        return {
          ...item,
          jobId: item.jobId ?? job?._id,
          batchId: item.batchId ?? job?.batchId,
          previewImageDataUrl:
            item.previewImageDataUrl ?? (job ? pendingImageDataUrls.get(job._id) : undefined),
          failureHint:
            item.failureHint ??
            (item.status === "failed"
              ? getImageCaptureFailureHint("failed", item.warnings)
              : undefined),
        };
      }),
    [initialItems, jobByDraftId, pendingImageDataUrls],
  );
}

/** 永続化された下書き一覧をキュー表示用の明細へ変換する。 */
function useLiveQueueItems({
  processingItems,
  drafts,
  categories,
  jobByDraftId,
  pendingImageDataUrls,
}: {
  processingItems: AiExpenseQueueItem[];
  drafts: DraftLists;
  categories: AiExpenseQueueCategory[];
  jobByDraftId: JobByDraftId;
  pendingImageDataUrls: Map<string, string>;
}) {
  return useMemo(() => {
    const mapDraft = (draft: AiExpenseQueueDraftSource): AiExpenseQueueItem => {
      const job = jobByDraftId.get(draft._id);
      return {
        ...mapDraftToQueueItem(draft, {}, categories, pendingImageDataUrls.get(job?._id ?? "")),
        jobId: job?._id,
        batchId: job?.batchId,
      };
    };

    return [
      ...processingItems,
      ...(drafts.readyDrafts ?? []).map(mapDraft),
      ...(drafts.needsReviewDrafts ?? []).map(mapDraft),
      ...(drafts.failedDrafts ?? []).map(mapDraft),
      ...(drafts.registeredDrafts ?? []).map(mapDraft),
    ];
  }, [
    processingItems,
    drafts.failedDrafts,
    drafts.needsReviewDrafts,
    drafts.readyDrafts,
    drafts.registeredDrafts,
    categories,
    jobByDraftId,
    pendingImageDataUrls,
  ]);
}

/** 初期表示またはライブ取得のどちらかから、表示対象の明細を選ぶ。 */
function useVisibleQueueItems({
  initialItemsWithSessionData,
  processingItems,
  liveItems,
  hiddenItemIds,
}: {
  initialItemsWithSessionData: AiExpenseQueueItem[] | undefined;
  processingItems: AiExpenseQueueItem[];
  liveItems: AiExpenseQueueItem[];
  hiddenItemIds: string[];
}) {
  return useMemo(() => {
    if (initialItemsWithSessionData && initialItemsWithSessionData.length > 0) {
      return [...initialItemsWithSessionData, ...processingItems].filter(
        (item) => !hiddenItemIds.includes(item.id),
      );
    }
    return liveItems.filter((item) => !hiddenItemIds.includes(item.id));
  }, [hiddenItemIds, initialItemsWithSessionData, processingItems, liveItems]);
}

/** 表示明細をセクション別・操作単位別に分ける。 */
function useGroupedQueueItems(items: AiExpenseQueueItem[], sessionBatches: AiExpenseUploadBatch[]) {
  const readySectionItems = useMemo(
    () => items.filter((item) => getSectionKey(item.status) === "ready"),
    [items],
  );
  const readyItems = useMemo(() => items.filter((item) => item.status === "ready"), [items]);
  const readyItemIds = useMemo(() => readyItems.map((item) => item.id), [readyItems]);
  const groupedItems = {
    processing: items.filter((item) => getSectionKey(item.status) === "processing"),
    ready: readySectionItems,
    needs_review: items.filter((item) => getSectionKey(item.status) === "needs_review"),
    failed: items.filter((item) => getSectionKey(item.status) === "failed"),
    registered: items.filter((item) => getSectionKey(item.status) === "registered"),
  };
  const clearableItems = items.filter(
    (item) => item.status !== "registered" && item.status !== "registering",
  );
  const sessionBatchIds = useMemo(
    () => new Set(sessionBatches.map((batch) => batch.batchId)),
    [sessionBatches],
  );
  const unbatchedReadyItems = readyItems.filter(
    (item) => !item.batchId || !sessionBatchIds.has(item.batchId),
  );
  return { clearableItems, groupedItems, readyItemIds, readyItems, unbatchedReadyItems };
}

/** 解析ジョブと下書きから、キュー画面に出す明細集合を組み立てる。 */
export function useAiExpenseQueueItems({
  activeJobs,
  drafts,
  initialItems,
  categories,
  hiddenItemIds,
  pendingImageDataUrls,
  sessionBatches,
  jobByDraftId,
}: {
  activeJobs: Doc<"receiptAnalysisImageJobs">[] | undefined;
  drafts: DraftLists;
  initialItems?: AiExpenseQueueItem[];
  categories: AiExpenseQueueCategory[];
  hiddenItemIds: string[];
  pendingImageDataUrls: Map<string, string>;
  sessionBatches: AiExpenseUploadBatch[];
  jobByDraftId: JobByDraftId;
}) {
  const processingItems = useProcessingQueueItems(activeJobs, pendingImageDataUrls);
  const initialItemsWithSessionData = useInitialItemsWithSessionData(
    initialItems,
    jobByDraftId,
    pendingImageDataUrls,
  );
  const liveItems = useLiveQueueItems({
    processingItems,
    drafts,
    categories,
    jobByDraftId,
    pendingImageDataUrls,
  });
  const items = useVisibleQueueItems({
    initialItemsWithSessionData,
    processingItems,
    liveItems,
    hiddenItemIds,
  });
  const grouped = useGroupedQueueItems(items, sessionBatches);
  return { items, ...grouped };
}
