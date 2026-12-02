import { Box, Paper, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import {
  groupedMaxYen,
  stackedMaxYen,
  valueAxisEndMargin,
  yAxisWidthForLabels,
  yenAxisTickLabels,
} from "../../../utils/chartAxisLayout";
import type { YearlyTrendChartData } from "../utils/yearlyTrendChartData";
import {
  YearlyTrendChartBody,
  YearlyTrendChartHeader,
  type YearlyChartRenderConfig,
} from "./YearlyTrendChartSections";

export type YearlyChartMode = "balance" | "category";

type YearlyTrendChartProps = {
  chartData?: YearlyTrendChartData;
  isLoading?: boolean;
  mode: YearlyChartMode;
  onModeChange: (mode: YearlyChartMode) => void;
};

/** 年次チャートの系列・軸幅・データ有無を導出する。 */
function deriveYearlyChartRenderConfig({
  chartData,
  isCompact,
  mode,
}: {
  chartData?: YearlyTrendChartData;
  isCompact: boolean;
  mode: YearlyChartMode;
}): YearlyChartRenderConfig {
  const labels = chartData?.labels ?? [];
  const expense = chartData?.expense ?? [];
  const income = chartData?.income ?? [];
  const series = chartData?.series ?? [];
  const dataset = chartData?.dataset ?? [];
  // 縦軸は今のモードで実際に描く系列の値から決める。収支は支出と収入の並列、カテゴリ別は積み上げの合計。
  // 描かない収入を含めると、支出だけの軸が万円表記に丸められて読めなくなるため。
  const axisMaxYen =
    mode === "balance"
      ? groupedMaxYen(dataset, ["expense", "income"])
      : stackedMaxYen(
          dataset,
          series.map((entry) => entry.dataKey),
        );
  // 縦軸の目盛りは幅が固定だと切れるため、目盛りの文字数から幅を決める。
  const yAxisWidth = yAxisWidthForLabels(yenAxisTickLabels(axisMaxYen));
  // 横軸の最後の月ラベルは中央揃えで右へはみ出すため、最も長い月ラベルの半分の余白を取る。
  const chartMargin = {
    bottom: 28,
    left: yAxisWidth,
    right: valueAxisEndMargin(["12月"]),
    top: 16,
  };
  return {
    axisMaxYen,
    chartData,
    chartHeight: isCompact ? 220 : 260,
    chartMargin,
    dataset,
    expense,
    hasBalanceData: expense.some((value) => value > 0) || income.some((value) => value > 0),
    hasCategoryData: series.length > 0 && expense.some((value) => value > 0),
    income,
    labels,
    series,
    yAxisWidth,
  };
}

/** 年次収支・カテゴリ推移の表示modeに応じたチャートを表示する。 */
export function YearlyTrendChart({
  chartData,
  isLoading = false,
  mode,
  onModeChange,
}: YearlyTrendChartProps) {
  const theme = useTheme();
  const isCompact = useMediaQuery(theme.breakpoints.down("sm"));
  const config = deriveYearlyChartRenderConfig({ chartData, isCompact, mode });

  return (
    <Paper className="paper-panel" data-testid="yearly-trend-chart" elevation={0}>
      <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
        <YearlyTrendChartHeader mode={mode} onModeChange={onModeChange} />
        <YearlyTrendChartBody
          config={config}
          incomeColor={theme.palette.success.main}
          isLoading={isLoading}
          mode={mode}
        />
      </Box>
    </Paper>
  );
}
