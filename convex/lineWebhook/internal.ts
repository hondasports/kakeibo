import type { Id } from "../_generated/dataModel";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import type { QueryCtx } from "../_generated/server";
import {
  createLineWebhookMutationDeps,
  createLineWebhookQueryDeps,
} from "../../lib/convex/lineWebhook/lineWebhookDeps";
import { claimEvents as claimEventsUseCase } from "../../lib/usecase/lineWebhook/claimEvents";
import {
  markImageJobDrafted as markImageJobDraftedUseCase,
  markImageJobFailed as markImageJobFailedUseCase,
  markImageJobSkipped as markImageJobSkippedUseCase,
} from "../../lib/usecase/lineWebhook/imageJobTransitions";
import { loadImageProcessingContext as loadImageProcessingContextUseCase } from "../../lib/usecase/lineWebhook/loadImageProcessingContext";
import { consumeAnalysisQuotaForImageJob } from "../../lib/usecase/lineWebhook/consumeAnalysisQuotaForImageJob";
import {
  lineImageJobStatusValidator,
  lineImageSkipReasonValidator,
  lineWebhookEventInputValidator,
} from "./model";
import { LINE_GROUP_RESOLUTION_STATUSES } from "../../lib/domain/lineWebhook/activeGroupResolver";
import { LINE_IMAGE_ANALYSIS_QUOTA_OUTCOMES } from "../../lib/domain/lineWebhook/actionRunner";

export const claimEvents = internalMutation({
  args: {
    events: v.array(lineWebhookEventInputValidator),
  },
  returns: v.object({
    claimedCount: v.number(),
    duplicateCount: v.number(),
    scheduledGuideCount: v.number(),
    scheduledSummaryCount: v.number(),
    scheduledImageCount: v.number(),
  }),
  handler: async (ctx, args) => {
    return await claimEventsUseCase(createLineWebhookMutationDeps(ctx), args.events);
  },
});

/**
 * LINE画像jobの日次利用枠を atomic に消費する。
 * jobの消費済みフラグと送信者の所属を同じ transaction で確認し、
 * 消費とフラグのマークを atomic に行う。認証は行わない（webhook処理側で連携・同意・
 * グループ解決を済ませた上で呼ぶinternal）。
 */
export const consumeAnalysisDailyUsageForImageJob = internalMutation({
  args: {
    webhookEventId: v.string(),
    groupId: v.id("groups"),
  },
  returns: v.object({
    outcome: v.union(...LINE_IMAGE_ANALYSIS_QUOTA_OUTCOMES.map((outcome) => v.literal(outcome))),
  }),
  handler: async (ctx, args) => {
    return await consumeAnalysisQuotaForImageJob(ctx, args);
  },
});

const imageJobValidator = v.object({
  webhookEventId: v.string(),
  userId: v.string(),
  messageId: v.string(),
  status: lineImageJobStatusValidator,
  skipReason: v.optional(lineImageSkipReasonValidator),
  draftId: v.optional(v.id("aiExpenseDrafts")),
  analysisQuotaConsumed: v.optional(v.boolean()),
  analysisQuotaGroupId: v.optional(v.id("groups")),
});

export const getImageJob = internalQuery({
  args: { webhookEventId: v.string() },
  returns: v.union(imageJobValidator, v.null()),
  handler: async (ctx, args) => {
    const job = await createLineWebhookQueryDeps(ctx).imageJobs.findByWebhookEventId(
      args.webhookEventId,
    );
    if (job === null) return null;
    return {
      webhookEventId: job.webhookEventId,
      userId: job.userId,
      messageId: job.messageId,
      status: job.status,
      ...(job.skipReason === undefined ? {} : { skipReason: job.skipReason }),
      ...(job.draftId === undefined ? {} : { draftId: job.draftId as Id<"aiExpenseDrafts"> }),
      ...(job.analysisQuotaConsumed === undefined
        ? {}
        : { analysisQuotaConsumed: job.analysisQuotaConsumed }),
      ...(job.analysisQuotaGroupId === undefined
        ? {}
        : { analysisQuotaGroupId: job.analysisQuotaGroupId as Id<"groups"> }),
    };
  },
});

const categoryHintValidator = v.object({
  _id: v.id("categories"),
  name: v.string(),
  description: v.optional(v.string()),
});

export const loadImageProcessingContext = internalQuery({
  args: { userId: v.string(), fixedGroupId: v.optional(v.id("groups")) },
  returns: v.object({
    hasUniqueActiveLink: v.boolean(),
    hasConsent: v.boolean(),
    groupStatus: v.union(...LINE_GROUP_RESOLUTION_STATUSES.map((status) => v.literal(status))),
    groupId: v.optional(v.id("groups")),
    categories: v.array(categoryHintValidator),
  }),
  handler: async (ctx, args) => {
    return await loadImageProcessingContextHandler(ctx, args.userId, args.fixedGroupId);
  },
});

export async function loadImageProcessingContextHandler(
  ctx: QueryCtx,
  userId: string,
  fixedGroupId?: Id<"groups">,
) {
  const context = await loadImageProcessingContextUseCase(
    createLineWebhookQueryDeps(ctx),
    userId,
    fixedGroupId,
  );
  return {
    hasUniqueActiveLink: context.hasUniqueActiveLink,
    hasConsent: context.hasConsent,
    groupStatus: context.groupStatus,
    ...(context.groupId === undefined ? {} : { groupId: context.groupId as Id<"groups"> }),
    categories: context.categories.map((category) => ({
      _id: category.id as Id<"categories">,
      name: category.name,
      ...(category.description === undefined ? {} : { description: category.description }),
    })),
  };
}

export const markImageJobSkipped = internalMutation({
  args: {
    webhookEventId: v.string(),
    skipReason: lineImageSkipReasonValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await markImageJobSkippedUseCase(
      createLineWebhookMutationDeps(ctx),
      args.webhookEventId,
      args.skipReason,
    );
    return null;
  },
});

export const markImageJobDrafted = internalMutation({
  args: {
    webhookEventId: v.string(),
    draftId: v.id("aiExpenseDrafts"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await markImageJobDraftedUseCase(
      createLineWebhookMutationDeps(ctx),
      args.webhookEventId,
      args.draftId,
    );
    return null;
  },
});

export const markImageJobFailed = internalMutation({
  args: {
    webhookEventId: v.string(),
    draftId: v.optional(v.id("aiExpenseDrafts")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await markImageJobFailedUseCase(
      createLineWebhookMutationDeps(ctx),
      args.webhookEventId,
      args.draftId,
    );
    return null;
  },
});
