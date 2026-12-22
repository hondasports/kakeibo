import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import type { QueryCtx } from "../_generated/server";
import { LINE_REPLY_KINDS, type LineReplyKind } from "../../lib/domain/lineSummary/quickReply";
import type { SummaryReplyJobArgs } from "../../lib/domain/lineWebhook/scheduler";
import { createLineWebhookQueryDeps } from "../../lib/convex/lineWebhook/lineWebhookDeps";
import { buildSummaryReply } from "../../lib/usecase/lineWebhook/buildSummaryReply";

const lineReplyKindValidator = v.union(...LINE_REPLY_KINDS.map((kind) => v.literal(kind)));

const summaryReplyValidator = v.object({
  replyText: v.string(),
  replyKind: lineReplyKindValidator,
});

export async function buildSummaryReplyHandler(
  ctx: QueryCtx,
  args: Omit<SummaryReplyJobArgs, "replyToken">,
): Promise<{ replyText: string; replyKind: LineReplyKind }> {
  return await buildSummaryReply(createLineWebhookQueryDeps(ctx), args);
}

export const buildReply = internalQuery({
  args: {
    userId: v.string(),
    linkId: v.id("lineAccountLinks"),
    lineUserId: v.string(),
    messageText: v.string(),
    nowMs: v.number(),
  },
  returns: summaryReplyValidator,
  handler: buildSummaryReplyHandler,
});
