import { useMemo } from "react";
import { useQueries, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import {
  MAX_RECEIPT_ANALYSIS_DRAFT_IDS,
  RECEIPT_ANALYSIS_RETRY_DRAFT_STATUSES,
} from "../../../../lib/domain/receiptAnalysisJobs/rules";
import type { AiExpenseUploadBatch } from "../types/types";

type DraftStatusSource = {
  _id: string;
  status: string;
};

/** アップロード批次・再解析対象・draft別の解析ジョブを束ねる。 */
export function useAiExpenseQueueJobs({
  activeJobs,
  sessionBatches,
  retryBatchIds = [],
  needsReviewDrafts,
  failedDrafts,
  hiddenItemIds,
}: {
  activeJobs: Doc<"receiptAnalysisImageJobs">[] | undefined;
  sessionBatches: AiExpenseUploadBatch[];
  retryBatchIds?: string[];
  needsReviewDrafts: DraftStatusSource[] | undefined;
  failedDrafts: DraftStatusSource[] | undefined;
  hiddenItemIds: string[];
}) {
  const batchQueries = useMemo(
    () =>
      Object.fromEntries(
        [...new Set([...sessionBatches.map((batch) => batch.batchId), ...retryBatchIds])].map(
          (batchId) => [
            batchId,
            {
              query: api.receiptAnalysisJobs.queries.listJobsByBatch,
              args: { batchId: batchId as Id<"receiptAnalysisBatches"> },
            },
          ],
        ),
      ),
    [sessionBatches, retryBatchIds],
  );
  const batchResults = useQueries(batchQueries);
  const batchJobs = useMemo(
    () =>
      Object.values(batchResults).flatMap((result) => {
        if (result instanceof Error) throw result;
        return (result as Doc<"receiptAnalysisImageJobs">[] | undefined) ?? [];
      }),
    [batchResults],
  );
  const retryDraftIds = useMemo(() => {
    const linkedDraftIds = new Set([...batchJobs, ...(activeJobs ?? [])].map((job) => job.draftId));
    // initialItemsには表示用の固定IDがあるため、検索元にしない。
    const candidates = [...(needsReviewDrafts ?? []), ...(failedDrafts ?? [])].map((draft) => ({
      id: draft._id,
      status: draft.status,
    }));
    return [
      ...new Set(
        candidates
          .filter(
            (draft) =>
              RECEIPT_ANALYSIS_RETRY_DRAFT_STATUSES.some((status) => status === draft.status) &&
              !linkedDraftIds.has(draft.id as Id<"aiExpenseDrafts">) &&
              !hiddenItemIds.includes(draft.id),
          )
          .map((draft) => draft.id as Id<"aiExpenseDrafts">),
      ),
    ].slice(0, MAX_RECEIPT_ANALYSIS_DRAFT_IDS);
  }, [activeJobs, batchJobs, failedDrafts, hiddenItemIds, needsReviewDrafts]);
  const retryDraftJobs = useQuery(
    api.receiptAnalysisJobs.queries.listJobsByDraftIds,
    retryDraftIds.length > 0 ? { draftIds: retryDraftIds } : "skip",
  );
  const jobs = useMemo(() => {
    const byId = new Map(
      [...batchJobs, ...(activeJobs ?? []), ...(retryDraftJobs ?? [])].map((job) => [job._id, job]),
    );
    return [...byId.values()];
  }, [activeJobs, batchJobs, retryDraftJobs]);
  const jobByDraftId = useMemo(() => {
    const result = new Map<string, Doc<"receiptAnalysisImageJobs">>();
    for (const job of jobs ?? []) {
      if (job.draftId) {
        result.set(job.draftId, job);
      }
    }
    return result;
  }, [jobs]);

  return { jobs, jobByDraftId };
}
