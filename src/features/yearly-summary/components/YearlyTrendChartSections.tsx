import { LineChart } from "@mui/x-charts/LineChart";
import { Box, Skeleton, Stack, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useReducedMotion } from "framer-motion";
import { formatYenAxisTick } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import {
  buildYearlyChartAriaLabel,
  buildYearlyLineSeries,
  type YearlyTrendChartData,
} from "../utils/yearlyTrendChartData";
import type { YearlyChartMode } from "./YearlyTrendChart";

export type YearlyChartRenderConfig = {
  axisMaxYen: number;
  chartData?: YearlyTrendChartData;
  chartHeight: number;
  chartMargin: { bottom: number; left: number; right: number; top: number };
  dataset: YearlyTrendChartData["dataset"];
  expense: YearlyTrendChartData["expense"];
  hasBalanceData: boolean;
  hasCategoryData: boolean;
  income: YearlyTrendChartData["income"];
  labels: YearlyTrendChartData["labels"];
  series: YearlyTrendChartData["series"];
  yAxisWidth: number;
};

/** 年次グラフの表示modeを切り替える。 */
export function YearlyTrendModeToggle({
  mode,
  onModeChange,
}: {
  mode: YearlyChartMode;
  onModeChange: (mode: YearlyChartMode) => void;
}) {
  const shouldReduceMotion = useReducedMotion() ?? false;
  const stateTransition = shouldReduceMotion
    ? "none"
    : `color ${designTokens.motion.duration.short}ms var(--motion-easing-standard), background-color ${designTokens.motion.duration.short}ms var(--motion-easing-standard)`;
  const toggleButtonSx = (selected: boolean) => ({
    ...focusVisibleOutlineSx,
    backgroundColor: "transparent",
    borderRadius: designTokens.radius.sm,
    boxShadow: selected ? "inset 0 -3px 0 0 currentColor" : "none",
    color: selected ? "primary.dark" : "text.secondary",
    fontWeight: selected ? 700 : 500,
    minHeight: designTokens.size.buttonMinHeightSp,
    transition: stateTransition,
    "&.Mui-selected": {
      backgroundColor: "transparent",
      "&:hover": { backgroundColor: "var(--color-surface-sunken)" },
    },
    "&:hover": { backgroundColor: "var(--color-surface-sunken)" },
  });

  return (
    <ToggleButtonGroup
      aria-label="年次グラフの表示切替"
      exclusive
      onChange={(_event, nextMode: YearlyChartMode | null) => {
        if (nextMode !== null) {
          onModeChange(nextMode);
        }
      }}
      size="small"
      value={mode}
    >
      <ToggleButton
        aria-label="収支の折れ線グラフ"
        disableRipple
        sx={toggleButtonSx(mode === "balance")}
        value="balance"
      >
        収支推移
      </ToggleButton>
      <ToggleButton
        aria-label="カテゴリ別の積み上げ面グラフ"
        disableRipple
        sx={toggleButtonSx(mode === "category")}
        value="category"
      >
        カテゴリ別
      </ToggleButton>
    </ToggleButtonGroup>
  );
}

/** 見出しと表示mode切替を並べる。 */
export function YearlyTrendChartHeader({
  mode,
  onModeChange,
}: {
  mode: YearlyChartMode;
  onModeChange: (mode: YearlyChartMode) => void;
}) {
  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      spacing={1.5}
      sx={{
        alignItems: { xs: "stretch", sm: "center" },
        justifyContent: "space-between",
        mb: 1.5,
      }}
    >
      <Typography component="h2" variant="h6">
        月ごとの収支推移
      </Typography>
      <YearlyTrendModeToggle mode={mode} onModeChange={onModeChange} />
    </Stack>
  );
}

/** 年次グラフのaria labelを決める。 */
function resolveYearlyChartAriaLabel(config: YearlyChartRenderConfig, mode: YearlyChartMode) {
  if (config.chartData) return buildYearlyChartAriaLabel(mode, config.chartData);
  return mode === "balance" ? "月ごとの収支推移グラフ" : "カテゴリ別の積み上げ面グラフ";
}

/** 月ごとの収支またはカテゴリ別推移を折れ線・面グラフで描画する。 */
export function YearlyTrendLineChart({
  config,
  incomeColor,
  mode,
}: {
  config: YearlyChartRenderConfig;
  incomeColor: string;
  mode: YearlyChartMode;
}) {
  return (
    <Box
      aria-label={resolveYearlyChartAriaLabel(config, mode)}
      data-chart-height={config.chartHeight}
      role="img"
      sx={{
        minWidth: 0,
        width: "100%",
        "& text": { fontVariantNumeric: "tabular-nums" },
      }}
    >
      <LineChart
        dataset={config.dataset}
        grid={{ horizontal: true }}
        height={config.chartHeight}
        hideLegend={mode === "balance"}
        margin={config.chartMargin}
        series={buildYearlyLineSeries(
          mode,
          {
            dataset: config.dataset,
            expense: config.expense,
            income: config.income,
            labels: config.labels,
            series: config.series,
          },
          {
            expense: designTokens.color.brand.sparrow,
            income: incomeColor,
          },
        )}
        skipAnimation
        xAxis={[{ dataKey: "label", scaleType: "point" }]}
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

/** 読込・空状態・グラフのいずれかを表示する。 */
export function YearlyTrendChartBody({
  config,
  incomeColor,
  isLoading,
  mode,
}: {
  config: YearlyChartRenderConfig;
  incomeColor: string;
  isLoading: boolean;
  mode: YearlyChartMode;
}) {
  if (isLoading) {
    return (
      <Skeleton
        animation={false}
        data-testid="yearly-trend-chart-loading"
        height={config.chartHeight}
        variant="rectangular"
      />
    );
  }
  if (mode === "balance" && !config.hasBalanceData) {
    return (
      <Typography color="text.secondary" data-testid="yearly-trend-chart-empty" variant="body2">
        月ごとの収支データがあると表示されます
      </Typography>
    );
  }
  if (mode === "category" && !config.hasCategoryData) {
    return (
      <Typography color="text.secondary" data-testid="yearly-trend-chart-empty" variant="body2">
        カテゴリ別の支出データがあると表示されます
      </Typography>
    );
  }
  return <YearlyTrendLineChart config={config} incomeColor={incomeColor} mode={mode} />;
}
