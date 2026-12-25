import type { Doc, Id } from "../../../convex/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../../convex/_generated/server";
import { deleteDraftAndItems } from "../aiExpenseDrafts/draftRepository";
import { persistFailedDraft } from "../aiExpenseDrafts/createFromExtraction";
import {
  ACTIVE_RECEIPT_ANALYSIS_JOB_STATUSES,
  type ReceiptAnalysisBatchRecord,
  type ReceiptAnalysisJobRecord,
  type ReceiptAnalysisJobStatus,
} from "../../domain/receiptAnalysisJobs/records";
import type {
  ReceiptAnalysisReader,
  ReceiptAnalysisStore,
} from "../../domain/receiptAnalysisJobs/store";

export const getReceiptAnalysisBatchDocument = (
  ctx: Pick<QueryCtx, "db">,
  id: Id<"receiptAnalysisBatches">,
) => ctx.db.get(id);

export const getReceiptAnalysisJobDocument = (
  ctx: Pick<QueryCtx, "db">,
  id: Id<"receiptAnalysisImageJobs">,
) => ctx.db.get(id);

function toBatchRecord(doc: Doc<"receiptAnalysisBatches">): ReceiptAnalysisBatchRecord {
  return {
    id: doc._id,
    creationTime: doc._creationTime,
    groupId: doc.groupId,
    ...(doc.createdByUserId === undefined ? {} : { createdByUserId: doc.createdByUserId }),
    totalCount: doc.totalCount,
    processedCount: doc.processedCount,
    status: doc.status,
    ...(doc.aiReviewNotificationScheduledAt === undefined
      ? {}
      : { aiReviewNotificationScheduledAt: doc.aiReviewNotificationScheduledAt }),
    ...(doc.aiReviewLineNotificationConsumedAt === undefined
      ? {}
      : { aiReviewLineNotificationConsumedAt: doc.aiReviewLineNotificationConsumedAt }),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function toJobRecord(doc: Doc<"receiptAnalysisImageJobs">): ReceiptAnalysisJobRecord {
  return {
    id: doc._id,
    creationTime: doc._creationTime,
    batchId: doc.batchId,
    groupId: doc.groupId,
    imageIndex: doc.imageIndex,
    fileName: doc.fileName,
    status: doc.status,
    ...(doc.draftId === undefined ? {} : { draftId: doc.draftId }),
    ...(doc.error === undefined ? {} : { error: doc.error }),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * バッチのジョブが指す下書きのうち、実在して確認待ち（needs_review）のものを数える。
 * ジョブの status は解析が終わった時点から変わらず、下書きの確認・登録・削除を反映しないため、
 * 下書きを正本にする。バッチのジョブは limit 件までなので、読み込み件数は決まっている。
 */
async function countNeedsReviewDraftsByBatch(
  ctx: Pick<QueryCtx, "db">,
  batchId: string,
  limit: number,
): Promise<number> {
  const batch = await ctx.db.get(batchId as Id<"receiptAnalysisBatches">);
  if (batch === null) return 0;
  const jobs = await ctx.db
    .query("receiptAnalysisImageJobs")
    .withIndex("by_batch_id", (q) => q.eq("batchId", batch._id))
    .take(limit);
  const draftIds = new Set<Id<"aiExpenseDrafts">>();
  for (const job of jobs) if (job.draftId !== undefined) draftIds.add(job.draftId);
  const drafts = await Promise.all([...draftIds].map((draftId) => ctx.db.get(draftId)));
  return drafts.filter(
    (draft) => draft !== null && draft.groupId === batch.groupId && draft.status === "needs_review",
  ).length;
}

export function batchRecordToDoc(
  record: ReceiptAnalysisBatchRecord,
): Doc<"receiptAnalysisBatches"> {
  const { id, creationTime, groupId, ...fields } = record;
  return {
    _id: id as Id<"receiptAnalysisBatches">,
    _creationTime: creationTime,
    groupId: groupId as Id<"groups">,
    ...fields,
  };
}

export function jobRecordToDoc(record: ReceiptAnalysisJobRecord): Doc<"receiptAnalysisImageJobs"> {
  const { id, creationTime, batchId, groupId, draftId, ...fields } = record;
  return {
    _id: id as Id<"receiptAnalysisImageJobs">,
    _creationTime: creationTime,
    batchId: batchId as Id<"receiptAnalysisBatches">,
    groupId: groupId as Id<"groups">,
    ...(draftId === undefined ? {} : { draftId: draftId as Id<"aiExpenseDrafts"> }),
    ...fields,
  };
}

async function listActiveJobsByGroup(
  ctx: Pick<QueryCtx, "db">,
  groupId: string,
  limit: number,
): Promise<ReceiptAnalysisJobRecord[]> {
  const jobsByStatus = await Promise.all(
    ACTIVE_RECEIPT_ANALYSIS_JOB_STATUSES.map((status) =>
      ctx.db
        .query("receiptAnalysisImageJobs")
        .withIndex("by_group_id_and_status", (q) =>
          q.eq("groupId", groupId as Id<"groups">).eq("status", status),
        )
        .order("desc")
        .take(limit),
    ),
  );
  return jobsByStatus
    .flat()
    .sort((a, b) => b.createdAt - a.createdAt || b._creationTime - a._creationTime)
    .slice(0, limit)
    .map(toJobRecord);
}

async function listJobsByStatusUpdatedBefore(
  ctx: Pick<QueryCtx, "db">,
  status: ReceiptAnalysisJobStatus,
  updatedBefore: number,
  limit: number,
): Promise<ReceiptAnalysisJobRecord[]> {
  const docs = await ctx.db
    .query("receiptAnalysisImageJobs")
    .withIndex("by_status_and_updated_at", (q) =>
      q.eq("status", status).lt("updatedAt", updatedBefore),
    )
    .take(limit);
  return docs.map(toJobRecord);
}

/** batch documentをdomain recordへ変換して読み込む。 */
async function readBatchRecord(ctx: Pick<QueryCtx, "db">, id: string) {
  const doc = await ctx.db.get(id as Id<"receiptAnalysisBatches">);
  return doc === null ? null : toBatchRecord(doc);
}

/** job documentをdomain recordへ変換して読み込む。 */
async function readJobRecord(ctx: Pick<QueryCtx, "db">, id: string) {
  const doc = await ctx.db.get(id as Id<"receiptAnalysisImageJobs">);
  return doc === null ? null : toJobRecord(doc);
}

/** batchに属するjobを作成順で読み込む。 */
async function readJobsByBatch(ctx: Pick<QueryCtx, "db">, batchId: string, limit?: number) {
  const query = ctx.db
    .query("receiptAnalysisImageJobs")
    .withIndex("by_batch_id", (q) => q.eq("batchId", batchId as Id<"receiptAnalysisBatches">))
    .order("asc");
  const docs = limit === undefined ? await query.collect() : await query.take(limit);
  return docs.map(toJobRecord);
}

/** draftIdを持つjobを1件読み込む。 */
async function readJobByDraftId(ctx: Pick<QueryCtx, "db">, draftId: string) {
  const doc = await ctx.db
    .query("receiptAnalysisImageJobs")
    .withIndex("by_draft_id", (q) => q.eq("draftId", draftId as Id<"aiExpenseDrafts">))
    .unique();
  return doc === null ? null : toJobRecord(doc);
}

/** batch集約の書き込み操作をConvex DBへ適用するstoreを作る。 */
function createReceiptAnalysisBatchStore(ctx: Pick<MutationCtx, "db">) {
  return {
    async insertBatch(fields: Parameters<ReceiptAnalysisStore["insertBatch"]>[0]) {
      const { groupId, ...rest } = fields;
      return await ctx.db.insert("receiptAnalysisBatches", {
        ...rest,
        groupId: groupId as Id<"groups">,
      });
    },
    async patchBatch(id: string, fields: Parameters<ReceiptAnalysisStore["patchBatch"]>[1]) {
      const { groupId, ...rest } = fields;
      await ctx.db.patch(id as Id<"receiptAnalysisBatches">, {
        ...rest,
        ...(groupId === undefined ? {} : { groupId: groupId as Id<"groups"> }),
      });
    },
    async takeBatchesByGroupAndUser(groupId: string, userId: string, limit: number) {
      const docs = await ctx.db
        .query("receiptAnalysisBatches")
        .withIndex("by_group_id_and_created_by_user_id", (q) =>
          q.eq("groupId", groupId as Id<"groups">).eq("createdByUserId", userId),
        )
        .order("asc")
        .take(limit);
      return docs.map(toBatchRecord);
    },
    async deleteBatch(id: string) {
      await ctx.db.delete(id as Id<"receiptAnalysisBatches">);
    },
  };
}

/** job集約の書き込み操作をConvex DBへ適用するstoreを作る。 */
function createReceiptAnalysisJobStore(ctx: Pick<MutationCtx, "db">) {
  return {
    async insertJob(fields: Parameters<ReceiptAnalysisStore["insertJob"]>[0]) {
      const { batchId, groupId, draftId, ...rest } = fields;
      return await ctx.db.insert("receiptAnalysisImageJobs", {
        ...rest,
        batchId: batchId as Id<"receiptAnalysisBatches">,
        groupId: groupId as Id<"groups">,
        ...(draftId === undefined ? {} : { draftId: draftId as Id<"aiExpenseDrafts"> }),
      });
    },
    async patchJob(id: string, fields: Parameters<ReceiptAnalysisStore["patchJob"]>[1]) {
      const { draftId, ...rest } = fields;
      await ctx.db.patch(id as Id<"receiptAnalysisImageJobs">, {
        ...rest,
        ...(draftId === undefined ? {} : { draftId: draftId as Id<"aiExpenseDrafts"> }),
      });
    },
    async clearJobFields(
      id: string,
      fields: Parameters<ReceiptAnalysisStore["clearJobFields"]>[1],
    ) {
      const { clearDraftId, clearError, draftId, ...rest } = fields;
      await ctx.db.patch(id as Id<"receiptAnalysisImageJobs">, {
        ...rest,
        ...(clearDraftId
          ? { draftId: undefined }
          : draftId === undefined
            ? {}
            : { draftId: draftId as Id<"aiExpenseDrafts"> }),
        ...(clearError ? { error: undefined } : {}),
      });
    },
    async deleteJob(id: string) {
      await ctx.db.delete(id as Id<"receiptAnalysisImageJobs">);
    },
  };
}

/** 解析結果draftの読み書きをConvex DBへ適用するstoreを作る。 */
function createReceiptAnalysisDraftStore(ctx: Pick<MutationCtx, "db">) {
  return {
    async getDraft(id: string) {
      const doc = await ctx.db.get(id as Id<"aiExpenseDrafts">);
      return doc === null
        ? null
        : {
            id: doc._id,
            groupId: doc.groupId,
            status: doc.status,
            updatedAt: doc.updatedAt,
            warnings: doc.warnings,
          };
    },
    async setDraftWarnings(id: string, warnings: string[]) {
      await ctx.db.patch(id as Id<"aiExpenseDrafts">, { warnings });
    },
    async insertFailedAnalysisDraft({
      groupId,
      createdByUserId,
      imageFileName,
      warning,
    }: Parameters<ReceiptAnalysisStore["insertFailedAnalysisDraft"]>[0]) {
      const draft = await persistFailedDraft(
        ctx,
        {
          // createdByUserId の無い旧 batch 由来の job でも失敗 draft は作る。
          // 空文字は実ユーザーの tokenIdentifier と衝突しない。
          userId: createdByUserId ?? "",
          groupId: groupId as Id<"groups">,
        },
        {
          groupId: groupId as Id<"groups">,
          warning,
          imageFileName,
        },
      );
      return draft._id;
    },
    deleteDraftAndItems: (draftId: string, groupId: string) =>
      deleteDraftAndItems(
        ctx as MutationCtx,
        draftId as Id<"aiExpenseDrafts">,
        groupId as Id<"groups">,
      ),
  };
}

/** receipt analysis用の読み込み操作を束ねる。 */
function createReceiptAnalysisReadStore(ctx: Pick<QueryCtx, "db">) {
  return {
    getBatch: (id: string) => readBatchRecord(ctx, id),
    getJob: (id: string) => readJobRecord(ctx, id),
    listJobsByBatch: (batchId: string, limit?: number) => readJobsByBatch(ctx, batchId, limit),
    listActiveJobsByGroup: (groupId: string, limit: number) =>
      listActiveJobsByGroup(ctx, groupId, limit),
    listJobsByStatusUpdatedBefore: (
      status: ReceiptAnalysisJobStatus,
      updatedBefore: number,
      limit: number,
    ) => listJobsByStatusUpdatedBefore(ctx, status, updatedBefore, limit),
    findJobByDraftId: (draftId: string) => readJobByDraftId(ctx, draftId),
  };
}

/** Convex DBのreceipt analysis storeを組み立てる。 */
export function createReceiptAnalysisStore(ctx: Pick<MutationCtx, "db">): ReceiptAnalysisStore {
  return {
    ...createReceiptAnalysisReadStore(ctx),
    ...createReceiptAnalysisBatchStore(ctx),
    ...createReceiptAnalysisJobStore(ctx),
    ...createReceiptAnalysisDraftStore(ctx),
    countNeedsReviewDraftsByBatch: (batchId, limit) =>
      countNeedsReviewDraftsByBatch(ctx, batchId, limit),
  };
}

/** Convex DBのreceipt analysis readerを組み立てる。 */
export function createReceiptAnalysisReader(ctx: Pick<QueryCtx, "db">): ReceiptAnalysisReader {
  return createReceiptAnalysisReadStore(ctx);
}
