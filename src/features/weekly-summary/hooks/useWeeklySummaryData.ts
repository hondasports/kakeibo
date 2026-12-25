import { api } from "../../../../convex/_generated/api";
import { useQuery, useQuery_experimental } from "convex/react";
import { buildWeeklyExpenseChartData } from "../utils/weeklyExpenseChartData";
import type { ReceiptItem } from "../../summary-shared/types/types";

const EMPTY_RECEIPTS: ReceiptItem[] = [];

/** 週次サマリー・カテゴリ・4週推移と一覧データを取得する。 */
export function useWeeklySummaryData({
  weekStartDate,
  currentWeekStartDate,
}: {
  weekStartDate: string;
  currentWeekStartDate: string;
}) {
  const weeklySummary = useQuery(api.receipts.summaries.getWeekSummaryWithCategories, {
    weekStartDate,
  });
  const hasAnyRecord =
    weeklySummary != null && (weeklySummary.count ?? 0) + (weeklySummary.incomeCount ?? 0) > 0;
  const shouldLoadLatestRecordDate =
    weeklySummary != null && !hasAnyRecord && weekStartDate !== currentWeekStartDate;
  const latestRecordDateQuery = useQuery(
    api.receipts.summaries.getLatestRecordDate,
    shouldLoadLatestRecordDate ? {} : "skip",
  );
  const latestRecordDate = shouldLoadLatestRecordDate ? latestRecordDateQuery : undefined;
  const isLatestRecordLoading = shouldLoadLatestRecordDate && latestRecordDate === undefined;
  const categoriesResult = useQuery_experimental({
    query: api.categories.queries.listActive,
    args: {},
  });
  const categories =
    categoriesResult.status === "success" && Array.isArray(categoriesResult.data)
      ? categoriesResult.data
      : [];

  const fourWeeksResult = useQuery_experimental({
    query: api.receipts.summaries.getFourWeeksSummary,
    args: { weekStartDate },
  });
  const fourWeeksSummary = fourWeeksResult.status === "success" ? fourWeeksResult.data : undefined;
  const weeklyExpenseTrend =
    fourWeeksSummary != null && Array.isArray(fourWeeksSummary.weeks)
      ? buildWeeklyExpenseChartData({
          weeks: fourWeeksSummary.weeks,
          targetWeekStartDate: weekStartDate,
          currentWeekStartDate,
        })
      : undefined;
  const receipts =
    weeklySummary && Array.isArray(weeklySummary.receipts)
      ? weeklySummary.receipts
      : EMPTY_RECEIPTS;

  return {
    weeklySummary,
    categoriesResult,
    categories,
    fourWeeksResult,
    weeklyExpenseTrend,
    receipts,
    latestRecordDate,
    isLatestRecordLoading,
  };
}
