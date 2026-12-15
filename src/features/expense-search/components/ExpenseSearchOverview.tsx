import { Box } from "@mui/material";
import type { ExpenseSearchResult } from "../../../../lib/convex/expenseSearch/searchExpenses";
import { HistoryCategoryChart } from "./HistoryCategoryChart";
import { HistoryComparisonCard } from "./HistoryComparisonCard";
import { HistoryMetricsPanel } from "./HistoryMetricsPanel";
import { HistoryTrendChart } from "./HistoryTrendChart";

type ExpenseSearchOverviewProps = {
  displayResult: ExpenseSearchResult;
  periodLabel: string;
  onChartRangeSelect: (startDate: string, endDate: string) => void;
  onCategorySelect: (categoryId: string) => void;
};

/** 検索結果の集計・推移・カテゴリ比較を表示する。 */
export function ExpenseSearchOverview({
  displayResult,
  periodLabel,
  onChartRangeSelect,
  onCategorySelect,
}: ExpenseSearchOverviewProps) {
  return (
    <>
      <HistoryMetricsPanel
        expenseCount={displayResult.expenseCount}
        incomeCount={displayResult.incomeCount}
        netAmountYen={displayResult.netAmountYen}
        periodLabel={periodLabel}
        totalCount={displayResult.totalCount}
        totalExpenseYen={displayResult.totalExpenseYen}
        totalIncomeYen={displayResult.totalIncomeYen}
        truncated={displayResult.truncated}
      />
      <HistoryTrendChart
        points={displayResult.trend}
        onPointSelect={(point) => onChartRangeSelect(point.startDate, point.endDate)}
      />
      <Box
        sx={{
          alignItems: "start",
          display: "grid",
          gap: { xs: 2, lg: 3 },
          gridTemplateColumns:
            displayResult.comparison !== null ? { lg: "repeat(2, minmax(0, 1fr))" } : undefined,
        }}
      >
        <HistoryCategoryChart
          categories={displayResult.byCategory}
          onCategorySelect={onCategorySelect}
        />
        <HistoryComparisonCard
          comparison={displayResult.comparison}
          onCategorySelect={onCategorySelect}
        />
      </Box>
    </>
  );
}
