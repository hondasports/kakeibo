/**
 * LINE画像jobの日次利用枠の消費（1 transaction で完結する判定）。
 * 消費・消費済みマーク・所属の再確認を atomic に行い、自動再試行や
 * 処理中の所属解除で枠が不正に消費されないようにする。
 */
import type { MutationCtx } from "../../../convex/_generated/server";
import type { Id } from "../../../convex/_generated/dataModel";
import { ConvexError } from "convex/values";
import { consumeReceiptAnalysisDailyUsage } from "../../convex/receiptAnalysisJobs/dailyUsageConsumption";
import { isGroupDeleted } from "../../domain/groups/lifecycle";
import type { LineImageAnalysisQuotaOutcome } from "../../domain/lineWebhook/actionRunner";

export type ConsumeAnalysisQuotaOutcome = { outcome: LineImageAnalysisQuotaOutcome };

/**
 * job ごとに高々1回だけ日次枠を消費する。
 * - 消費済みフラグが立っていれば再消費しない（クラッシュ後の再試行で二重消費しない）。
 * - 初回消費では消費先groupIdをjobへ残し、再試行の解析対象をそのグループへ固定できるようにする。
 * - 消費時点で送信者の所属が無ければ消費しない（画像取得中の所属解除で旧グループの枠を減らさない）。
 * いずれも job への書き込みと枠の消費を同じ transaction で行う。
 */
export async function consumeAnalysisQuotaForImageJob(
  ctx: Pick<MutationCtx, "db">,
  args: { webhookEventId: string; groupId: Id<"groups"> },
): Promise<ConsumeAnalysisQuotaOutcome> {
  const job = await ctx.db
    .query("lineImageJobs")
    .withIndex("by_webhook_event_id", (q) => q.eq("webhookEventId", args.webhookEventId))
    .unique();
  if (job === null) {
    throw new ConvexError("画像ジョブが見つかりません");
  }
  if (job.analysisQuotaConsumed === true) {
    return { outcome: "already_consumed" };
  }
  const membership = await ctx.db
    .query("groupMembers")
    .withIndex("by_group_id_and_user_id", (q) =>
      q.eq("groupId", args.groupId).eq("userId", job.userId),
    )
    .unique();
  const group = await ctx.db.get(args.groupId);
  if (membership === null || group === null || isGroupDeleted(group)) {
    return { outcome: "membership_lost" };
  }
  const now = Date.now();
  const consumption = await consumeReceiptAnalysisDailyUsage(ctx, args.groupId, now);
  if (!consumption.consumed) {
    return { outcome: "capped" };
  }
  await ctx.db.patch(job._id, {
    analysisQuotaConsumed: true,
    analysisQuotaGroupId: args.groupId,
    updatedAt: now,
  });
  return { outcome: "consumed" };
}
