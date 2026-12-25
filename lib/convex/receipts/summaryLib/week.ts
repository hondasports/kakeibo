import type { QueryCtx } from "../../../../convex/_generated/server";
import { requireGroupMembership } from "../../../../convex/groups/membership";
import {
  getFourWeeksSummary,
  getWeekSummary,
  getWeekSummaryWithCategories,
  type FourWeeksSummaryResult,
  type WeekSummaryWithCategoriesResult,
} from "../../../usecase/receipts/summaries";
import { createSummaryStore } from "./summaryStore";

type GetWeekSummaryArgs = {
  weekStartDate: string;
};

/** getWeekSummary query の handler ロジック（テスト用に export） */
export async function getWeekSummaryHandler(ctx: QueryCtx, args: GetWeekSummaryArgs) {
  const { groupId } = await requireGroupMembership(ctx);
  return getWeekSummary(createSummaryStore(ctx), groupId, args);
}

type GetWeekSummaryWithCategoriesArgs = {
  weekStartDate: string;
};

export type WeekSummaryWithCategories = WeekSummaryWithCategoriesResult;

/** getWeekSummaryWithCategories query の handler ロジック（テスト用に export） */
export async function getWeekSummaryWithCategoriesHandler(
  ctx: QueryCtx,
  args: GetWeekSummaryWithCategoriesArgs,
): Promise<WeekSummaryWithCategories> {
  const { groupId } = await requireGroupMembership(ctx);
  return getWeekSummaryWithCategories(createSummaryStore(ctx), groupId, args);
}

export type FourWeeksSummaryData = FourWeeksSummaryResult;

type GetFourWeeksSummaryArgs = {
  weekStartDate: string;
};

/** getFourWeeksSummary query の handler ロジック（テスト用に export） */
export async function getFourWeeksSummaryHandler(
  ctx: QueryCtx,
  args: GetFourWeeksSummaryArgs,
): Promise<FourWeeksSummaryData> {
  const { groupId } = await requireGroupMembership(ctx);
  return getFourWeeksSummary(createSummaryStore(ctx), groupId, args);
}

/** getLatestRecordDate query の handler ロジック（テスト用に export） */
export async function getLatestRecordDateHandler(ctx: QueryCtx): Promise<string | null> {
  const { groupId } = await requireGroupMembership(ctx);
  const [latestEntries, latestLegacyReceipts] = await Promise.all([
    ctx.db
      .query("expenseEntries")
      .withIndex("by_group_id_and_date", (q) => q.eq("groupId", groupId))
      .order("desc")
      .take(1),
    ctx.db
      .query("receipts")
      .withIndex("by_group_id_and_date", (q) => q.eq("groupId", groupId))
      .order("desc")
      .take(1),
  ]);
  const latestEntryDate = latestEntries[0]?.date ?? null;
  const latestLegacyReceiptDate = latestLegacyReceipts[0]?.date ?? null;
  if (latestEntryDate === null) {
    return latestLegacyReceiptDate;
  }
  if (latestLegacyReceiptDate === null) {
    return latestEntryDate;
  }
  return latestEntryDate >= latestLegacyReceiptDate ? latestEntryDate : latestLegacyReceiptDate;
}
