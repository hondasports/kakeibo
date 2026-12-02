import { Box, Paper, Typography, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import {
  buildHistoryCategoryBreakdown,
  HISTORY_OTHER_CATEGORY_ID,
} from "../../../../lib/domain/expenseSearch/analytics";
import type { CategorySummary } from "../../../../lib/domain/receipt/summary";
import { yenAxisTickLabels } from "../../../utils/chartAxisLayout";
import {
  HistoryCategoryBarChart,
  HistoryCategoryChartEmpty,
  HistoryCategoryDetailList,
  HistoryCategorySelectionHint,
  type HistoryCategoryChartConfig,
} from "./HistoryCategoryChartSections";

/** 履歴カテゴリ集計からチャート描画に必要な値を導出する。 */
function deriveHistoryCategoryChartConfig({
  categories,
  isCompact,
}: {
  categories: CategorySummary[];
  isCompact: boolean;
}): HistoryCategoryChartConfig {
  const topCategories = buildHistoryCategoryBreakdown(categories);
  const hasOtherCategory = topCategories.some(
    (category) => category.categoryId === HISTORY_OTHER_CATEGORY_ID,
  );
  const totalAmountYen = categories.reduce((total, category) => total + category.totalAmountYen, 0);
  const axisMaxYen = topCategories.reduce(
    (max, category) => Math.max(max, category.totalAmountYen),
    0,
  );
  return {
    axisMaxYen,
    chartHeight: Math.max(180, topCategories.length * (isCompact ? 42 : 38) + 64),
    dataset: topCategories.map((category) => ({
      label: category.categoryName,
      amount: category.totalAmountYen,
    })),
    hasData: topCategories.some((category) => category.totalAmountYen > 0),
    hasOtherCategory,
    topCategories,
    totalAmountYen,
    // 横軸の最後の目盛りが右端で切れないよう、目盛りの文字数から右余白を決める。
    valueAxisLabels: yenAxisTickLabels(axisMaxYen),
  };
}

/** カテゴリ別支出のグラフと絞り込み一覧を表示する。 */
export function HistoryCategoryChart({
  categories,
  onCategorySelect,
}: {
  categories: CategorySummary[];
  onCategorySelect?: (categoryId: string) => void;
}) {
  const theme = useTheme();
  const isCompact = useMediaQuery(theme.breakpoints.down("sm"));
  const config = deriveHistoryCategoryChartConfig({ categories, isCompact });

  return (
    <Paper className="paper-panel" data-testid="history-category-chart" elevation={0}>
      <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Typography component="h2" sx={{ mb: 1.5 }} variant="h6">
          カテゴリ別支出
        </Typography>
        {config.hasData ? (
          <HistoryCategoryBarChart
            color={theme.palette.primary.main}
            config={config}
            isCompact={isCompact}
            onCategorySelect={onCategorySelect}
          />
        ) : (
          <HistoryCategoryChartEmpty />
        )}
        <HistoryCategoryDetailList config={config} onCategorySelect={onCategorySelect} />
        <HistoryCategorySelectionHint config={config} onCategorySelect={onCategorySelect} />
      </Box>
    </Paper>
  );
}
