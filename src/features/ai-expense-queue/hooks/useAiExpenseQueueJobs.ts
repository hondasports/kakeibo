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

/** セッション内・再解析バッチのjob購読クエリを組み立てる。 */
function buildBatchJobQueries(sessionBatches: AiExpenseUploadBatch[], retryBatchIds: string[]) {
  return Object.fromEntries(
    [...new Set([...sessionBatches.map((batch) => batch.batchId), ...retryBatchIds])].map(
      (batchId) => [
        batchId,
        {
          query: api.receiptAnalysisJobs.queries.listJobsByBatch,
          args: { batchId: batchId as Id<"receiptAnalysisBatches"> },
        },
      ],
    ),
  );
}

/** バッチ別クエリ結果をjob一覧へ平坦化する。 */
function flattenBatchJobResults(batchResults: Record<string, unknown>) {
  return Object.values(batchResults).flatMap((result) => {
    if (result instanceof Error) throw result;
    return (result as Doc<"receiptAnalysisImageJobs">[] | undefined) ?? [];
  });
}

/** 再解析できるが未購読の下書きIDを選ぶ。 */
function resolveRetryDraftIds({
  activeJobs,
  batchJobs,
  needsReviewDrafts,
  failedDrafts,
  hiddenItemIds,
}: {
  activeJobs: Doc<"receiptAnalysisImageJobs">[] | undefined;
  batchJobs: Doc<"receiptAnalysisImageJobs">[];
  needsReviewDrafts: DraftStatusSource[] | undefined;
  failedDrafts: DraftStatusSource[] | undefined;
  hiddenItemIds: string[];
}) {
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
}

/** job IDで重複を取り除き、後続の購読結果を優先する。 */
function mergeUniqueJobs(jobs: Doc<"receiptAnalysisImageJobs">[]) {
  const byId = new Map(jobs.map((job) => [job._id, job]));
  return [...byId.values()];
}

/** 下書きIDからjobを引ける索引を作る。 */
function indexJobsByDraftId(jobs: Doc<"receiptAnalysisImageJobs">[]) {
  const result = new Map<string, Doc<"receiptAnalysisImageJobs">>();
  for (const job of jobs) {
    if (job.draftId) {
      result.set(job.draftId, job);
    }
  }
  return result;
}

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
    () => buildBatchJobQueries(sessionBatches, retryBatchIds),
    [sessionBatches, retryBatchIds],
  );
  const batchResults = useQueries(batchQueries);
  const batchJobs = useMemo(() => flattenBatchJobResults(batchResults), [batchResults]);
  const retryDraftIds = useMemo(
    () =>
      resolveRetryDraftIds({
        activeJobs,
        batchJobs,
        needsReviewDrafts,
        failedDrafts,
        hiddenItemIds,
      }),
    [activeJobs, batchJobs, failedDrafts, hiddenItemIds, needsReviewDrafts],
  );
  const retryDraftJobs = useQuery(
    api.receiptAnalysisJobs.queries.listJobsByDraftIds,
    retryDraftIds.length > 0 ? { draftIds: retryDraftIds } : "skip",
  );
  const jobs = useMemo(
    () => mergeUniqueJobs([...batchJobs, ...(activeJobs ?? []), ...(retryDraftJobs ?? [])]),
    [activeJobs, batchJobs, retryDraftJobs],
  );
  const jobByDraftId = useMemo(() => indexJobsByDraftId(jobs), [jobs]);

  return { jobs, jobByDraftId };
}
