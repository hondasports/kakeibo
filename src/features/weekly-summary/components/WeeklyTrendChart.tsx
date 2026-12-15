import { Box, Paper, Typography, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import type { WeeklyExpenseChartData } from "../utils/weeklyExpenseChartData";
import { yAxisWidthForLabels, yenAxisTickLabels } from "../../../utils/chartAxisLayout";
import {
  WeeklyChartLegend,
  WeeklyChartRanges,
  WeeklyChartTotals,
  WeeklyExpenseBarChart,
  WeeklyTrendChartEmpty,
  WeeklyTrendChartLoading,
  type WeeklyChartRenderConfig,
} from "./WeeklyTrendChartSections";

type WeeklyTrendChartProps = {
  chartData?: WeeklyExpenseChartData;
  isLoading?: boolean;
};

/** 週別チャートの系列・軸幅・余白を導出する。 */
function deriveWeeklyChartRenderConfig({
  chartData,
  isCompact,
}: {
  chartData?: WeeklyExpenseChartData;
  isCompact: boolean;
}): WeeklyChartRenderConfig {
  const items = chartData?.items ?? [];
  const series = chartData?.series ?? [];
  const dataset = chartData?.dataset ?? [];
  const axisMaxYen = items.reduce((max, item) => Math.max(max, item.amount), 0);
  // 縦軸の目盛りは幅が固定だと "6,000円" が切れるため、目盛りの文字数から幅を決める。
  const yAxisWidth = yAxisWidthForLabels(yenAxisTickLabels(axisMaxYen));
  const chartMargin = { bottom: 28, left: yAxisWidth, right: isCompact ? 8 : 12, top: 16 };
  // 正本（docs/ui-ux-design.md §5.3）では約220pxの固定高を指定している
  const chartHeight = 220;
  return { axisMaxYen, chartHeight, chartMargin, dataset, items, series, yAxisWidth };
}

/** 週別支出推移の状態に応じたチャートpanelを表示する。 */
export function WeeklyTrendChart({ chartData, isLoading = false }: WeeklyTrendChartProps) {
  const theme = useTheme();
  const isCompact = !useMediaQuery(theme.breakpoints.up("md"));
  const config = deriveWeeklyChartRenderConfig({ chartData, isCompact });

  if (isLoading) {
    return <WeeklyTrendChartLoading chartHeight={config.chartHeight} />;
  }

  if (config.items.length === 0 || config.items.every((item) => item.amount === 0)) {
    return <WeeklyTrendChartEmpty />;
  }

  return (
    <Paper
      className="paper-panel weekly-trend-panel"
      data-testid="weekly-expense-trend-chart"
      elevation={0}
    >
      <Box className="weekly-trend-panel-content" sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Typography component="h2" sx={{ mb: 1.5 }} variant="h6">
          週別支出推移
        </Typography>
        <WeeklyChartTotals items={config.items} />
        <WeeklyExpenseBarChart config={config} fallbackColor={theme.palette.primary.main} />
        <WeeklyChartRanges items={config.items} />
        <WeeklyChartLegend series={config.series} />
      </Box>
    </Paper>
  );
}
