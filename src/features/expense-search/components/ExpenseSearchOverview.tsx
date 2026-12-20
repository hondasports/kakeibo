import { useState } from "react";
import { Box, Button, Collapse, Stack, Typography } from "@mui/material";
import type { ExpenseSearchResult } from "../../../../lib/convex/expenseSearch/searchExpenses";
import { formatYen } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import { HistoryCategoryChart } from "./HistoryCategoryChart";
import { HistoryComparisonCard } from "./HistoryComparisonCard";
import { HistoryMetricsPanel } from "./HistoryMetricsPanel";
import { HistoryTrendChart } from "./HistoryTrendChart";

const ANALYTICS_CONTENT_ID = "expense-search-analytics-content";

function formatAnalyticsSummaryText(displayResult: ExpenseSearchResult): string {
  const truncatedSuffix = displayResult.truncated ? "（先頭の一部を集計）" : "";
  if (displayResult.incomeCount > 0 && displayResult.expenseCount === 0) {
    return `該当 ${displayResult.totalCount}件・収入 ${formatYen(displayResult.totalIncomeYen)}${truncatedSuffix}`;
  }
  if (displayResult.incomeCount > 0 && displayResult.expenseCount > 0) {
    return `該当 ${displayResult.totalCount}件・支出 ${formatYen(displayResult.totalExpenseYen)}・収入 ${formatYen(displayResult.totalIncomeYen)}${truncatedSuffix}`;
  }
  return `該当 ${displayResult.totalCount}件・支出 ${formatYen(displayResult.totalExpenseYen)}${truncatedSuffix}`;
}

type ExpenseSearchOverviewProps = {
  displayResult: ExpenseSearchResult;
  periodLabel: string;
  onChartRangeSelect: (startDate: string, endDate: string) => void;
  onCategorySelect: (categoryId: string) => void;
};

/** 検索結果の1行集計と、折りたたみ可能な分析グラフを表示する。 */
export function ExpenseSearchOverview({
  displayResult,
  periodLabel,
  onChartRangeSelect,
  onCategorySelect,
}: ExpenseSearchOverviewProps) {
  // URLやストレージには保存せず、表示のたびに閉じた状態から始める。
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);

  return (
    <Box>
      <Box
        sx={{
          alignItems: "center",
          display: "flex",
          flexWrap: "wrap",
          gap: 1.5,
          justifyContent: "space-between",
        }}
      >
        <Typography
          sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}
          variant="body2"
        >
          {formatAnalyticsSummaryText(displayResult)}
        </Typography>
        <Button
          aria-controls={ANALYTICS_CONTENT_ID}
          aria-expanded={isAnalyticsOpen}
          onClick={() => setIsAnalyticsOpen((open) => !open)}
          size="small"
          sx={{
            minHeight: { xs: designTokens.size.buttonMinHeightSp, md: "auto" },
            ...focusVisibleOutlineSx,
          }}
          type="button"
          variant="text"
        >
          {isAnalyticsOpen ? "グラフを閉じる" : "グラフを見る"}
        </Button>
      </Box>
      <Collapse id={ANALYTICS_CONTENT_ID} in={isAnalyticsOpen} unmountOnExit>
        <Stack spacing={2} sx={{ pt: 1.5 }}>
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
        </Stack>
      </Collapse>
    </Box>
  );
}
