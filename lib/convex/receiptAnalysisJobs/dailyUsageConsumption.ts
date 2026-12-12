/**
 * レシート画像解析の日次利用枠の消費（Web・LINE 共有の正本）。
 * 有料解析の開始確定と同じ transaction で呼び、枠が残っていれば1だけ消費する。
 * 上限に達していれば消費せず拒否を返す。判定ルールは lib/domain/receiptAnalysisJobs/dailyUsage.ts が正本。
 */
import { ConvexError } from "convex/values";
import type { MutationCtx } from "../../../convex/_generated/server";
import type { Id } from "../../../convex/_generated/dataModel";
import { getTodayDateStringInJapan } from "../../domain/common/date";
import {
  isReceiptAnalysisDailyLimitReached,
  resolveEffectiveDailyUsageCount,
} from "../../domain/receiptAnalysisJobs/dailyUsage";

/**
 * グループの日次利用枠を1消費する。上限到達時は消費せず { consumed: false } を返す。
 * グループが無ければ throw する（書き込み前なので rollback してよい）。
 */
export async function consumeReceiptAnalysisDailyUsage(
  ctx: Pick<MutationCtx, "db">,
  groupId: Id<"groups">,
  now: number,
): Promise<{ consumed: boolean }> {
  const group = await ctx.db.get(groupId);
  if (!group) throw new ConvexError("グループが見つかりません");
  const todayJstDate = getTodayDateStringInJapan(now);
  const effectiveCount = resolveEffectiveDailyUsageCount(
    group.receiptAnalysisDailyUsage ?? null,
    todayJstDate,
  );
  if (isReceiptAnalysisDailyLimitReached(effectiveCount)) {
    return { consumed: false };
  }
  await ctx.db.patch(group._id, {
    receiptAnalysisDailyUsage: {
      jstDate: todayJstDate,
      count: effectiveCount + 1,
      updatedAt: now,
    },
  });
  return { consumed: true };
}
