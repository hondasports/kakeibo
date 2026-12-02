import { api } from "../../../../convex/_generated/api";
import { useCallback } from "react";
import { usePaginatedQuery, useQuery } from "convex/react";
import type { AiExpenseQueueCategory, AiExpenseQueueItem } from "../../../types/aiExpenseQueue";
import type { AiExpenseUploadBatch } from "../types/types";
import { useAiExpenseQueueBatchSummaries } from "./useAiExpenseQueueBatchSummaries";
import { useAiExpenseQueueItems } from "./useAiExpenseQueueItems";
import { useAiExpenseQueueJobs } from "./useAiExpenseQueueJobs";

const REGISTERED_PAGE_SIZE = 10;

function useRegisteredDraftsPage() {
  const registeredPage = usePaginatedQuery(
    api.aiExpenseDrafts.queries.listByStatusPaginated,
    { status: "registered" },
    { initialNumItems: REGISTERED_PAGE_SIZE },
  );
  const { loadMore } = registeredPage;
  const loadMoreRegistered = useCallback(() => loadMore(REGISTERED_PAGE_SIZE), [loadMore]);
  return { registeredPage, loadMoreRegistered };
}

/** AI支出キューの取得・整形・批次集計を束ねる。 */
export function useAiExpenseQueueData({
  categories,
  hiddenItemIds,
  pendingImageDataUrls,
  sessionBatches,
  retryBatchIds = [],
  initialItems,
}: {
  categories: AiExpenseQueueCategory[];
  hiddenItemIds: string[];
  pendingImageDataUrls: Map<string, string>;
  sessionBatches: AiExpenseUploadBatch[];
  retryBatchIds?: string[];
  initialItems?: AiExpenseQueueItem[];
}) {
  const readyDrafts = useQuery(api.aiExpenseDrafts.queries.listByStatus, { status: "ready" });
  const needsReviewDrafts = useQuery(api.aiExpenseDrafts.queries.listByStatus, {
    status: "needs_review",
  });
  const failedDrafts = useQuery(api.aiExpenseDrafts.queries.listByStatus, { status: "failed" });
  const { registeredPage, loadMoreRegistered } = useRegisteredDraftsPage();
  const activeJobs = useQuery(api.receiptAnalysisJobs.queries.listActiveJobs);
  const { jobs, jobByDraftId } = useAiExpenseQueueJobs({
    activeJobs,
    sessionBatches,
    retryBatchIds,
    needsReviewDrafts,
    failedDrafts,
    hiddenItemIds,
  });
  const queueItems = useAiExpenseQueueItems({
    activeJobs,
    drafts: {
      readyDrafts,
      needsReviewDrafts,
      failedDrafts,
      registeredDrafts: registeredPage.results,
    },
    initialItems,
    categories,
    hiddenItemIds,
    pendingImageDataUrls,
    sessionBatches,
    jobByDraftId,
  });
  const sessionBatchSummaries = useAiExpenseQueueBatchSummaries({
    items: queueItems.items,
    jobs,
    sessionBatches,
    hiddenItemIds,
    readyDrafts,
    needsReviewDrafts,
    failedDrafts,
  });

  return {
    ...queueItems,
    jobs,
    registeredListStatus: registeredPage.status,
    loadMoreRegistered,
    sessionBatchSummaries,
  };
}
