import { createE2eUnallocatedTaxDraftForUserHandler } from "./e2eDraftFixtures";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import {
  aiExpenseDraftConfidenceValidator,
  aiExpenseDraftDocumentTypeValidator,
  aiExpenseDraftReviewReasonValidator,
  markerDefinitionsValidator,
  receiptDraftItemFields,
  receiptRawObservationLineValidator,
  receiptLineClassificationValidator,
  receiptTotalResolutionValidator,
  receiptTaxDecisionValidator,
  receiptUserOverrideSnapshotValidator,
  taxSummaryValidator,
} from "./validators";
import {
  createFailedDraftFromImageAnalysisForUserHandler,
  createFailedDraftFromImageAnalysisHandler,
  createFromExtractionForUserHandler,
  createFromExtractionHandler,
} from "../../lib/convex/aiExpenseDrafts/createFromExtraction";
import { autoRegisterReadyDraftAsCreator as autoRegisterReadyDraftAsCreatorHandler } from "../../lib/convex/aiExpenseDrafts/autoRegister";
import { DRAFT_JUDGMENT_ITEM_LIMIT } from "../../lib/domain/aiExpenseDrafts/judgmentItemWindow";
import {
  createE2eReadyDraftForUserHandler,
  createE2eMixedTaxReviewDraftForUserHandler,
  createE2eTaxReviewDraftForUserHandler,
  createE2eTaxSummaryConflictDraftForUserHandler,
  deleteDraftsByUserBatchHandler,
} from "./e2eDraftFixtures";

export { deleteDraftAndItems } from "../../lib/convex/aiExpenseDrafts/draftRepository";
export {
  createFromExtractionHandler,
  createFromExtractionForUserHandler,
  createFailedDraftFromImageAnalysisHandler,
  createFailedDraftFromImageAnalysisForUserHandler,
} from "../../lib/convex/aiExpenseDrafts/createFromExtraction";
export {
  deleteDraftsByUserBatchHandler,
  createE2eReadyDraftForUserHandler,
  createE2eMixedTaxReviewDraftForUserHandler,
  createE2eTaxReviewDraftForUserHandler,
  createE2eTaxSummaryConflictDraftForUserHandler,
} from "./e2eDraftFixtures";
export type {
  CreateFromExtractionArgs,
  CreateFromExtractionForUserArgs,
  CreateFailedDraftFromImageAnalysisArgs,
  CreateFailedDraftFromImageAnalysisForUserArgs,
} from "../../lib/convex/aiExpenseDrafts/createFromExtraction";
export type {
  DeleteDraftsByUserBatchArgs,
  CreateE2eReadyDraftForUserArgs,
} from "./e2eDraftFixtures";

export const createFailedDraftFromImageAnalysis = internalMutation({
  args: {
    groupId: v.id("groups"),
    warning: v.string(),
    imageFileName: v.optional(v.string()),
  },
  handler: createFailedDraftFromImageAnalysisHandler,
});

const extractedDraftItemValidator = v.object(receiptDraftItemFields);

const extractedDraftArgs = {
  groupId: v.id("groups"),
  documentType: aiExpenseDraftDocumentTypeValidator,
  shopName: v.optional(v.string()),
  paymentPlace: v.optional(v.string()),
  payeeName: v.optional(v.string()),
  paymentPurpose: v.optional(v.string()),
  date: v.optional(v.string()),
  amountYen: v.optional(v.number()),
  taxSummaries: v.optional(v.array(taxSummaryValidator)),
  receiptTotalResolution: v.optional(receiptTotalResolutionValidator),
  receiptTaxDecision: v.optional(receiptTaxDecisionValidator),
  rawObservationLines: v.optional(v.array(receiptRawObservationLineValidator)),
  receiptLineClassifications: v.optional(v.array(receiptLineClassificationValidator)),
  preservedUserOverride: v.optional(receiptUserOverrideSnapshotValidator),
  markerDefinitions: v.optional(markerDefinitionsValidator),
  categoryId: v.optional(v.id("categories")),
  imageFileName: v.optional(v.string()),
  confidence: aiExpenseDraftConfidenceValidator,
  warnings: v.array(v.string()),
  reviewReasons: v.optional(v.array(aiExpenseDraftReviewReasonValidator)),
  items: v.optional(v.array(extractedDraftItemValidator)),
};

export const createFromExtraction = internalMutation({
  args: extractedDraftArgs,
  handler: createFromExtractionHandler,
});

export const createFromExtractionForUser = internalMutation({
  args: {
    userId: v.string(),
    ...extractedDraftArgs,
  },
  handler: createFromExtractionForUserHandler,
});

export const createFailedDraftFromImageAnalysisForUser = internalMutation({
  args: {
    userId: v.string(),
    groupId: v.id("groups"),
    warning: v.string(),
    imageFileName: v.optional(v.string()),
  },
  handler: createFailedDraftFromImageAnalysisForUserHandler,
});

export const autoRegisterReadyDraftAsCreator = internalMutation({
  args: {
    draftId: v.id("aiExpenseDrafts"),
  },
  returns: v.object({
    outcome: v.union(
      v.literal("registered"),
      v.literal("already_registered"),
      v.literal("not_ready"),
      v.literal("failed"),
    ),
    reason: v.optional(v.string()),
  }),
  handler: async (ctx, args) => await autoRegisterReadyDraftAsCreatorHandler(ctx, args),
});

export const getForReanalysis = internalQuery({
  args: {
    draftId: v.id("aiExpenseDrafts"),
    groupId: v.id("groups"),
  },
  handler: async (ctx, args) => {
    const draft = await ctx.db.get(args.draftId);
    if (draft?.groupId !== args.groupId) {
      return null;
    }
    const items = await ctx.db
      .query("aiExpenseDraftItems")
      .withIndex("by_group_id_and_draft_id", (q) =>
        q.eq("groupId", args.groupId).eq("draftId", args.draftId),
      )
      .order("asc")
      .take(DRAFT_JUDGMENT_ITEM_LIMIT + 1);
    return { draft, items };
  },
});

export const deleteDraftsByUserBatch = internalMutation({
  args: {
    groupId: v.id("groups"),
    userId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: deleteDraftsByUserBatchHandler,
});

export const createE2eReadyDraftForUser = internalMutation({
  args: {
    groupId: v.id("groups"),
    createdByUserId: v.string(),
    categoryId: v.id("categories"),
    secondaryCategoryId: v.optional(v.id("categories")),
  },
  handler: createE2eReadyDraftForUserHandler,
});

export const createE2eTaxReviewDraftForUser = internalMutation({
  args: {
    groupId: v.id("groups"),
    createdByUserId: v.string(),
    categoryId: v.id("categories"),
    secondaryCategoryId: v.optional(v.id("categories")),
    receiptCase: v.optional(
      v.union(
        v.literal("unproven1003"),
        v.literal("printed1003"),
        v.literal("basis890"),
        v.literal("summary892"),
        v.literal("summary892_unknown"),
        v.literal("summary892_tax52"),
        v.literal("summary892_conflict10"),
        v.literal("summary892_conflictBoth"),
      ),
    ),
  },
  returns: v.id("aiExpenseDrafts"),
  handler: createE2eTaxReviewDraftForUserHandler,
});

export const createE2eMixedTaxReviewDraftForUser = internalMutation({
  args: {
    groupId: v.id("groups"),
    createdByUserId: v.string(),
    categoryId: v.id("categories"),
    secondaryCategoryId: v.optional(v.id("categories")),
  },
  handler: createE2eMixedTaxReviewDraftForUserHandler,
});

export const createE2eTaxSummaryConflictDraftForUser = internalMutation({
  args: {
    groupId: v.id("groups"),
    createdByUserId: v.string(),
    categoryId: v.id("categories"),
    secondaryCategoryId: v.optional(v.id("categories")),
  },
  handler: createE2eTaxSummaryConflictDraftForUserHandler,
});

export const createE2eUnallocatedTaxDraftForUser = internalMutation({
  args: { groupId: v.id("groups"), createdByUserId: v.string(), categoryId: v.id("categories") },
  handler: createE2eUnallocatedTaxDraftForUserHandler,
});
