import { BarChart } from "@mui/x-charts/BarChart";
import { Box, Skeleton, Stack, Typography } from "@mui/material";
import type { Theme } from "@mui/material/styles";
import type { HistoryTrendPoint } from "../../../../lib/domain/expenseSearch/analytics";
import {
  formatYen,
  formatYenAxisTick,
  formatYenCompact,
} from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import { historyTrendPointLabel } from "./historyTrendChartModel";

/** 推移グラフの読み込み状態を表示する。 */
export function HistoryTrendChartLoading({ height }: { height: number }) {
  return (
    <Skeleton data-testid="history-trend-chart-loading" height={height} variant="rectangular" />
  );
}

/** 推移グラフの空状態を表示する。 */
export function HistoryTrendChartEmpty() {
  return (
    <Typography
      sx={{ color: "text.secondary" }}
      data-testid="history-trend-chart-empty"
      variant="body2"
    >
      期間内の支出・収入データがあると表示されます
    </Typography>
  );
}

/** 支出・収入の凡例を表示する。 */
export function HistoryTrendChartLegend() {
  return (
    <Stack aria-label="期間推移の凡例" direction="row" spacing={2} useFlexGap>
      <Typography color="primary.main" variant="caption">
        支出
      </Typography>
      <Typography color="success.main" variant="caption">
        収入
      </Typography>
    </Stack>
  );
}

/** 期間選択による推移点の絞り込み操作を表示する。 */
export function HistoryTrendPeriodSelect({
  onPointSelect,
  points,
}: {
  onPointSelect: (point: HistoryTrendPoint) => void;
  points: HistoryTrendPoint[];
}) {
  return (
    <Stack spacing={0.75} sx={{ mt: 1 }}>
      <Typography sx={{ color: "text.secondary" }} variant="caption">
        グラフをクリックするか、期間選択から選ぶと、その期間で絞り込めます
      </Typography>
      <Box
        aria-label="期間推移の期間選択"
        component="select"
        defaultValue=""
        id="history-trend-period-select"
        key={points.map((point) => point.key).join(",")}
        onChange={(event) => {
          const point = points.find((candidate) => candidate.key === event.target.value);
          if (point !== undefined) {
            onPointSelect(point);
          }
        }}
        sx={{
          alignSelf: "flex-start",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 1,
          color: "text.primary",
          fontVariantNumeric: "tabular-nums",
          minHeight: designTokens.size.buttonMinHeightSp,
          minWidth: 180,
          px: 1,
          ...focusVisibleOutlineSx,
        }}
      >
        <option value="">期間を選択</option>
        {points.map((point) => (
          <option key={point.key} value={point.key}>
            {`${historyTrendPointLabel(point)} 支出${formatYen(point.totalExpenseYen)}・収入${formatYen(point.totalIncomeYen)}`}
          </option>
        ))}
      </Box>
    </Stack>
  );
}

/** 支出・収入の期間推移棒グラフを表示する。 */
export function HistoryTrendBarChart({
  axisMaxYen,
  chartHeight,
  chartMargin,
  dataset,
  onPointSelect,
  points,
  theme,
  yAxisWidth,
}: {
  axisMaxYen: number;
  chartHeight: number;
  chartMargin: { bottom: number; left: number; right: number; top: number };
  dataset: Array<{ label: string; expense: number; income: number }>;
  onPointSelect?: (point: HistoryTrendPoint) => void;
  points: HistoryTrendPoint[];
  theme: Theme;
  yAxisWidth: number;
}) {
  return (
    <Box
      aria-label="期間推移グラフ"
      data-chart-height={chartHeight}
      role="img"
      sx={{ fontVariantNumeric: "tabular-nums", minWidth: 0, width: "100%" }}
    >
      <BarChart
        axisHighlight={{ x: "band" }}
        borderRadius={6}
        colors={[theme.palette.primary.main, theme.palette.success.main]}
        dataset={dataset}
        height={chartHeight}
        hideLegend
        margin={chartMargin}
        onItemClick={(_event, item) => {
          const point = points[item.dataIndex];
          if (point !== undefined) {
            onPointSelect?.(point);
          }
        }}
        series={[
          {
            dataKey: "expense",
            label: "支出",
            valueFormatter: (value: number | null) => formatYenCompact(value ?? 0),
          },
          {
            dataKey: "income",
            label: "収入",
            valueFormatter: (value: number | null) => formatYenCompact(value ?? 0),
          },
        ]}
        skipAnimation
        xAxis={[{ dataKey: "label", scaleType: "band" }]}
        yAxis={[
          {
            valueFormatter: (value: number | null) => formatYenAxisTick(value ?? 0, axisMaxYen),
            width: yAxisWidth,
          },
        ]}
      />
    </Box>
  );
}
