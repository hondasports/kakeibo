import { useMemo } from "react";
import type { Doc } from "../../../../convex/_generated/dataModel";
import type { AiExpenseQueueItem } from "../../../types/aiExpenseQueue";
import type { AiExpenseQueueBatchSummary, AiExpenseUploadBatch } from "../types/types";

type DraftIdSource = {
  _id: string;
};

/** まだ登録されていない下書きID集合を算出する。 */
function useUnregisteredDraftIds({
  readyDrafts,
  needsReviewDrafts,
  failedDrafts,
}: {
  readyDrafts: DraftIdSource[] | undefined;
  needsReviewDrafts: DraftIdSource[] | undefined;
  failedDrafts: DraftIdSource[] | undefined;
}) {
  return useMemo(() => {
    if (
      readyDrafts === undefined ||
      needsReviewDrafts === undefined ||
      failedDrafts === undefined
    ) {
      return undefined;
    }
    return new Set(
      [...readyDrafts, ...needsReviewDrafts, ...failedDrafts].map((draft) => draft._id),
    );
  }, [failedDrafts, needsReviewDrafts, readyDrafts]);
}

function itemsByJobId(items: AiExpenseQueueItem[]) {
  const itemByJobId = new Map<string, AiExpenseQueueItem>();
  for (const item of items) {
    if (item.jobId) {
      itemByJobId.set(item.jobId, item);
    }
  }
  return itemByJobId;
}

function summarizeBatch({
  batch,
  itemByJobId,
  registeredOutsidePageCount,
}: {
  batch: AiExpenseUploadBatch;
  itemByJobId: Map<string, AiExpenseQueueItem>;
  registeredOutsidePageCount: number;
}): AiExpenseQueueBatchSummary {
  const batchItems = batch.jobIds.flatMap((jobId) => {
    const item = itemByJobId.get(jobId);
    return item ? [item] : [];
  });
  const readyItems = batchItems.filter((item) => item.status === "ready");
  const queuedCount = batchItems.filter((item) => item.status === "queued").length;
  const analyzingCount = batchItems.filter((item) => item.status === "analyzing").length;
  const needsReviewCount = batchItems.filter((item) => item.status === "needs_review").length;
  const failedCount = batchItems.filter((item) => item.status === "failed").length;
  const registeredCount =
    batchItems.filter((item) => item.status === "registered").length + registeredOutsidePageCount;

  return {
    ...batch,
    totalCount: batch.jobIds.length,
    readyItems,
    queuedCount,
    analyzingCount,
    processingCount: queuedCount + analyzingCount,
    readyCount: readyItems.length,
    needsReviewCount,
    failedCount,
    registeredCount,
    missingCount: batch.jobIds.length - batchItems.length - registeredOutsidePageCount,
    isAllReady:
      batchItems.length === batch.jobIds.length &&
      batchItems.length > 0 &&
      batchItems.every((item) => item.status === "ready"),
  };
}

/** セッション中のアップロード批次ごとの進捗を集計する。 */
export function useAiExpenseQueueBatchSummaries({
  items,
  jobs,
  sessionBatches,
  hiddenItemIds,
  readyDrafts,
  needsReviewDrafts,
  failedDrafts,
}: {
  items: AiExpenseQueueItem[];
  jobs: Doc<"receiptAnalysisImageJobs">[];
  sessionBatches: AiExpenseUploadBatch[];
  hiddenItemIds: string[];
  readyDrafts: DraftIdSource[] | undefined;
  needsReviewDrafts: DraftIdSource[] | undefined;
  failedDrafts: DraftIdSource[] | undefined;
}) {
  const unregisteredDraftIds = useUnregisteredDraftIds({
    readyDrafts,
    needsReviewDrafts,
    failedDrafts,
  });
  return useMemo<AiExpenseQueueBatchSummary[]>(() => {
    const itemByJobId = itemsByJobId(items);
    const jobById = new Map((jobs ?? []).map((job) => [job._id as string, job]));
    // 登録済みは初回ページ分しか読まないため、下書きを作り終えたジョブのうち
    // 未登録の一覧（ready / needs_review / failed）に無いものを登録済みとみなす。
    // 削除した下書きは hiddenItemIds に残るので、登録済みに数えない。
    const isRegisteredOutsidePage = (jobId: string) => {
      const draftId = jobById.get(jobId)?.draftId;
      return (
        unregisteredDraftIds !== undefined &&
        draftId !== undefined &&
        !unregisteredDraftIds.has(draftId) &&
        !hiddenItemIds.includes(draftId)
      );
    };

    return sessionBatches.flatMap((batch) => {
      const registeredOutsidePageCount = batch.jobIds.filter(
        (jobId) => !itemByJobId.has(jobId) && isRegisteredOutsidePage(jobId),
      ).length;
      const summary = summarizeBatch({ batch, itemByJobId, registeredOutsidePageCount });
      return summary.registeredCount === summary.totalCount ? [] : [summary];
    });
  }, [hiddenItemIds, items, jobs, sessionBatches, unregisteredDraftIds]);
}
