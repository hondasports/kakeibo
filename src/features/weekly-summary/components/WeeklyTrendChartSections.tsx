import { BarChart } from "@mui/x-charts/BarChart";
import { Box, Paper, Skeleton, Stack, Typography } from "@mui/material";
import {
  formatWeeklyExpenseTooltipHeading,
  type WeeklyExpenseChartData,
} from "../utils/weeklyExpenseChartData";
import { formatYen, formatYenAxisTick } from "../../../../lib/domain/common/currency";
import { formatDateForDisplay } from "../../../utils/date";

// 視覚的には隠しつつ、スクリーンリーダーには読み上げさせるための定番スタイル
const visuallyHiddenSx = {
  position: "absolute",
  width: "1px",
  height: "1px",
  padding: 0,
  margin: "-1px",
  overflow: "hidden",
  clip: "rect(0, 0, 0, 0)",
  whiteSpace: "nowrap",
  border: 0,
} as const;

type WeeklyChartItem = WeeklyExpenseChartData["items"][number];
type WeeklyChartSeries = WeeklyExpenseChartData["series"];

export type WeeklyChartRenderConfig = {
  axisMaxYen: number;
  chartHeight: number;
  chartMargin: { bottom: number; left: number; right: number; top: number };
  dataset: WeeklyExpenseChartData["dataset"];
  items: WeeklyExpenseChartData["items"];
  series: WeeklyChartSeries;
  yAxisWidth: number;
};

/** チャート読み込み中のpanelを表示する。 */
export function WeeklyTrendChartLoading({ chartHeight }: { chartHeight: number }) {
  return (
    <Paper
      className="paper-panel weekly-trend-panel"
      data-testid="weekly-expense-trend-loading"
      elevation={0}
    >
      <Box className="weekly-trend-panel-content" sx={{ p: 2.5 }}>
        <Typography component="h2" sx={{ mb: 1.5 }} variant="h6">
          週別支出推移
        </Typography>
        <Skeleton height={chartHeight} variant="rectangular" />
      </Box>
    </Paper>
  );
}

/** 週別支出がない状態のpanelを表示する。 */
export function WeeklyTrendChartEmpty() {
  return (
    <Paper
      className="paper-panel weekly-trend-panel"
      data-testid="weekly-expense-trend-empty"
      elevation={0}
    >
      <Box className="weekly-trend-panel-content" sx={{ p: 2.5 }}>
        <Typography component="h2" sx={{ mb: 1.5 }} variant="h6">
          週別支出推移
        </Typography>
        <Typography color="text.secondary" variant="body2">
          週別の支出データがあると表示されます
        </Typography>
      </Box>
    </Paper>
  );
}

/** 週ごとの支出合計をグラフ上の一覧として表示する。 */
export function WeeklyChartTotals({ items }: { items: WeeklyChartItem[] }) {
  return (
    <Box className="weekly-chart-totals" aria-label="週ごとの支出合計" role="group">
      {items.map((item) => (
        <Typography key={item.weekStartDate} sx={{ fontWeight: 700 }} variant="caption">
          <Box component="span" sx={visuallyHiddenSx}>
            {item.label}
          </Box>
          {formatYen(item.amount)}
        </Typography>
      ))}
    </Box>
  );
}

/** 週ごとの期間ラベルを表示する。 */
export function WeeklyChartRanges({ items }: { items: WeeklyChartItem[] }) {
  return (
    <Box className="weekly-chart-ranges" aria-label="週ごとの期間" role="group">
      {items.map((item) => (
        <Typography key={item.weekStartDate} color="text.secondary" variant="caption">
          {formatDateForDisplay(item.weekStartDate)}〜{formatDateForDisplay(item.weekEndDate)}
        </Typography>
      ))}
    </Box>
  );
}

/** カテゴリ別積み上げの凡例を表示する。 */
export function WeeklyChartLegend({ series }: { series: WeeklyChartSeries }) {
  if (series.length === 0) return null;
  return (
    <Stack
      aria-label="カテゴリ凡例"
      className="weekly-chart-legend"
      role="group"
      direction="row"
      useFlexGap
    >
      {series.map((entry) => (
        <Stack direction="row" key={entry.dataKey} spacing={0.75} sx={{ alignItems: "center" }}>
          <Box
            aria-hidden
            sx={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: entry.color }}
          />
          <Typography variant="caption">{entry.label}</Typography>
        </Stack>
      ))}
    </Stack>
  );
}

/** 週別支出の積み上げ棒グラフを描画する。 */
export function WeeklyExpenseBarChart({
  config,
  fallbackColor,
}: {
  config: WeeklyChartRenderConfig;
  fallbackColor: string;
}) {
  const valueFormatter = (value: number | null) => (value === null ? null : formatYen(value));
  const chartSeries =
    config.series.length > 0
      ? config.series.map(({ dataKey, label }) => ({
          dataKey,
          label,
          stack: "total",
          valueFormatter,
        }))
      : [{ dataKey: "amount", label: "支出合計", valueFormatter }];

  return (
    <Box
      aria-label="週別支出推移グラフ"
      data-chart-height={config.chartHeight}
      role="img"
      sx={{ minWidth: 0, width: "100%" }}
    >
      <BarChart
        axisHighlight={{ x: "band" }}
        borderRadius={6}
        colors={
          config.series.length > 0 ? config.series.map((entry) => entry.color) : [fallbackColor]
        }
        dataset={config.dataset}
        height={config.chartHeight}
        hideLegend
        margin={config.chartMargin}
        series={chartSeries}
        skipAnimation
        xAxis={[
          {
            dataKey: "label",
            scaleType: "band",
            valueFormatter: (label: string, { location }) => {
              if (location !== "tooltip") return label;
              const week = config.items.find((item) => item.label === label);
              return week ? formatWeeklyExpenseTooltipHeading(week) : label;
            },
          },
        ]}
        yAxis={[
          {
            valueFormatter: (value: number | null) =>
              formatYenAxisTick(value ?? 0, config.axisMaxYen),
            width: config.yAxisWidth,
          },
        ]}
      />
    </Box>
  );
}
