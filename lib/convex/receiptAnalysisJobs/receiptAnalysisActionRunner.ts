import { ConvexError } from "convex/values";
import { DRAFT_JUDGMENT_ITEM_LIMIT } from "../../domain/aiExpenseDrafts/judgmentItemWindow";
import { getReviewItemReplaceErrorMessage } from "../../domain/aiExpenseDrafts/reviewItemReplace";
import { assertReceiptImageConsent } from "../../domain/receiptImageExtraction/rules";
import { api, internal } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { ActionCtx } from "../../../convex/_generated/server";
import { snapshotReceiptDraftValues } from "../aiExpenseDrafts/receiptDataContract";
import {
  analyzeReceiptImageToDraftCore,
  readReceiptImageConsent,
  getSafeFailureWarning,
} from "../receiptImageExtraction/analyzeReceiptImageCore";
import { getExtractorMode } from "../receiptImageExtraction/mode";
import { measureReceiptExtractionSave } from "../receiptImageExtraction/telemetry";
import type { ReceiptUserOverrideSnapshot } from "../../domain/aiExpenseDrafts/receiptDataContract";
import type { ReceiptAnalysisActionRunner } from "../../domain/receiptAnalysisJobs/actionRunner";
import { toJobRecord } from "./convexReceiptAnalysisStore";
import type { DraftResultImageJobStatus } from "../../domain/receiptAnalysisJobs/status";

type ReanalysisBundle = NonNullable<Awaited<ReturnType<typeof loadDraftForReanalysis>>>;
type PreservedOverrideDraft = ReanalysisBundle["draft"];

/** reanalysis用のdraftと明細bundleを読む。 */
async function loadDraftForReanalysis(ctx: ActionCtx, draftId: string, groupId: string) {
  return ctx.runQuery(internal.aiExpenseDrafts.internal.getForReanalysis, {
    draftId: draftId as Id<"aiExpenseDrafts">,
    groupId: groupId as Id<"groups">,
  });
}

/** 明示保存済みまたは金額確定済みのユーザー上書きsnapshotを復元する。 */
function resolvePreservedUserOverride(
  draft: PreservedOverrideDraft,
  items: Parameters<typeof snapshotReceiptDraftValues>[1],
) {
  const value: ReceiptUserOverrideSnapshot<Id<"categories">> | undefined =
    draft.receiptUserOverride ??
    (draft.receiptTotalResolution?.candidates.some(
      (candidate) => candidate.source === "user_confirmed",
    )
      ? {
          source: "user",
          updatedAt: draft.updatedAt,
          fields: ["amountYen", "receiptTotalResolution"],
          values: snapshotReceiptDraftValues(draft, items),
        }
      : undefined);
  return { draftUpdatedAt: draft.updatedAt, value };
}

/** 解析jobの権限・状態・attempt操作をConvex adapterへ写す。 */
function createReceiptAnalysisJobAccess(ctx: ActionCtx) {
  return {
    async assertConsent() {
      assertReceiptImageConsent(await readReceiptImageConsent(ctx));
    },
    async getMyGroup() {
      const group: { _id: Id<"groups"> } | null = await ctx.runQuery(
        api.groups.queries.getMyGroup,
        {},
      );
      return group === null ? null : { id: group._id };
    },
    async getJob(jobId: string) {
      const job = await ctx.runQuery(internal.receiptAnalysisJobs.internal.getJobById, {
        jobId: jobId as Id<"receiptAnalysisImageJobs">,
      });
      return toJobRecord(job);
    },
    startAttempt: (jobId: string, expectedDraftId: string | null) =>
      ctx.runMutation(internal.receiptAnalysisJobs.internal.updateJobStatus, {
        jobId: jobId as Id<"receiptAnalysisImageJobs">,
        status: "running",
        expectedDraftId: expectedDraftId as Id<"aiExpenseDrafts"> | null,
      }),
    async waitForMockExtractor() {
      if (getExtractorMode(process.env.APP_ENV) === "mock") {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    },
  };
}

/** 画像解析と失敗draft作成をConvex adapterへ写す。 */
function createReceiptAnalysisDraftOperations(ctx: ActionCtx) {
  return {
    async loadPreservedUserOverride(draftId: string, groupId: string) {
      const bundle = await loadDraftForReanalysis(ctx, draftId, groupId);
      if ((bundle?.items.length ?? 0) > DRAFT_JUDGMENT_ITEM_LIMIT) {
        throw new ConvexError(getReviewItemReplaceErrorMessage("existing_items_exceed_window"));
      }
      const draft = bundle?.draft ?? null;
      if (!draft) return null;
      return resolvePreservedUserOverride(draft, bundle?.items ?? []);
    },
    async analyzeImage(args: Parameters<ReceiptAnalysisActionRunner["analyzeImage"]>[0]) {
      const draft = await analyzeReceiptImageToDraftCore(ctx, {
        groupId: args.groupId as Id<"groups">,
        imageDataUrl: args.imageDataUrl,
        imageFileName: args.imageFileName,
        telemetryId: args.telemetryId,
        preservedUserOverride: args.preservedUserOverride as
          | ReceiptUserOverrideSnapshot<Id<"categories">>
          | undefined,
      });
      return {
        id: draft._id,
        status: draft.status as DraftResultImageJobStatus,
        updatedAt: draft.updatedAt,
        ...(draft.warnings === undefined ? {} : { warnings: draft.warnings }),
      };
    },
    async createFailureDraft(
      telemetryId: string,
      imageFileName: string,
      error: unknown,
      groupId: string,
    ) {
      const draft = await measureReceiptExtractionSave(telemetryId, "failure_draft", () =>
        ctx.runMutation(internal.aiExpenseDrafts.internal.createFailedDraftFromImageAnalysis, {
          groupId: groupId as Id<"groups">,
          warning: getSafeFailureWarning(error),
          imageFileName,
        }),
      );
      return {
        id: draft._id,
        status: draft.status as DraftResultImageJobStatus,
        updatedAt: draft.updatedAt,
        ...(draft.warnings === undefined ? {} : { warnings: draft.warnings }),
      };
    },
    finalizeAttempt: (args: Parameters<ReceiptAnalysisActionRunner["finalizeAttempt"]>[0]) =>
      ctx.runMutation(internal.receiptAnalysisJobs.internal.finalizeAnalysisAttempt, {
        jobId: args.jobId as Id<"receiptAnalysisImageJobs">,
        groupId: args.groupId as Id<"groups">,
        expectedDraftId: args.expectedDraftId as Id<"aiExpenseDrafts"> | null,
        ...(args.expectedDraftUpdatedAt === undefined
          ? {}
          : { expectedDraftUpdatedAt: args.expectedDraftUpdatedAt }),
        newDraftId: args.newDraftId as Id<"aiExpenseDrafts">,
        status: args.status,
        ...(args.error === undefined ? {} : { error: args.error }),
      }),
  };
}

/** batch進捗とレビュー通知をConvex adapterへ写す。 */
function createReceiptAnalysisBatchOperations(ctx: ActionCtx) {
  return {
    async recomputeBatchProgress(batchId: string) {
      await ctx.runMutation(internal.receiptAnalysisJobs.internal.recomputeBatchProgress, {
        batchId: batchId as Id<"receiptAnalysisBatches">,
      });
    },
    async getBatch(batchId: string) {
      const batch = await ctx.runQuery(internal.receiptAnalysisJobs.internal.getBatchById, {
        batchId: batchId as Id<"receiptAnalysisBatches">,
      });
      return batch === null
        ? null
        : batch.createdByUserId === undefined
          ? {}
          : { createdByUserId: batch.createdByUserId };
    },
    async enqueueAiReviewRequiredNotifications(args: { batchId: string; userId: string }) {
      await ctx.runMutation(internal.notifications.internal.enqueueAiReviewNotifications, {
        batchId: args.batchId as Id<"receiptAnalysisBatches">,
        userId: args.userId,
      });
    },
  };
}

export function createReceiptAnalysisActionRunner(ctx: ActionCtx): ReceiptAnalysisActionRunner {
  return {
    ...createReceiptAnalysisJobAccess(ctx),
    ...createReceiptAnalysisDraftOperations(ctx),
    ...createReceiptAnalysisBatchOperations(ctx),
  };
}
