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
import { autoRegisterReadyDraftAsCreator } from "../../lib/convex/aiExpenseDrafts/autoRegister";
import {
  lineImageJobStatusValidator,
  lineImageSkipReasonValidator,
  lineWebhookEventInputValidator,
} from "./model";
import { LINE_GROUP_RESOLUTION_STATUSES } from "../../lib/domain/lineWebhook/activeGroupResolver";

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
    outcome: v.union(
      v.literal("consumed"),
      v.literal("already_consumed"),
      v.literal("capped"),
      v.literal("membership_lost"),
    ),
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
    };
  },
});

const categoryHintValidator = v.object({
  _id: v.id("categories"),
  name: v.string(),
  description: v.optional(v.string()),
});

export const loadImageProcessingContext = internalQuery({
  args: { userId: v.string() },
  returns: v.object({
    hasUniqueActiveLink: v.boolean(),
    hasConsent: v.boolean(),
    groupStatus: v.union(...LINE_GROUP_RESOLUTION_STATUSES.map((status) => v.literal(status))),
    groupId: v.optional(v.id("groups")),
    categories: v.array(categoryHintValidator),
  }),
  handler: async (ctx, args) => {
    return await loadImageProcessingContextHandler(ctx, args.userId);
  },
});

export async function loadImageProcessingContextHandler(ctx: QueryCtx, userId: string) {
  const context = await loadImageProcessingContextUseCase(createLineWebhookQueryDeps(ctx), userId);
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
  returns: v.object({
    registrationOutcome: v.union(
      v.literal("registered"),
      v.literal("already_registered"),
      v.literal("not_ready"),
      v.literal("failed"),
    ),
  }),
  handler: async (ctx, args) => {
    const deps = createLineWebhookMutationDeps(ctx);
    await markImageJobDraftedUseCase(deps, args.webhookEventId, args.draftId);
    // 下書きの job への紐付けと同じ transaction で ready 下書きを登録する。
    // 紐付け前に登録すると、紐付け完了前の障害で再試行が別下書きを作ったときに
    // 両方が登録されてしまう。紐付けと登録を atomic にすると重複を防げる（#1766）。
    const job = await deps.imageJobs.findByWebhookEventId(args.webhookEventId);
    if (job?.status === "drafted" && job.draftId === args.draftId) {
      const result = await autoRegisterReadyDraftAsCreator(ctx, { draftId: args.draftId });
      return { registrationOutcome: result.outcome };
    }
    return { registrationOutcome: "not_ready" as const };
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
