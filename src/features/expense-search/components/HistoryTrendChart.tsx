import { Box, Paper, Typography, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import type { HistoryTrendPoint } from "../../../../lib/domain/expenseSearch/analytics";
import { yAxisWidthForLabels } from "../../../utils/chartAxisLayout";
import { buildHistoryTrendChartModel } from "./historyTrendChartModel";
import {
  HistoryTrendBarChart,
  HistoryTrendChartEmpty,
  HistoryTrendChartLegend,
  HistoryTrendChartLoading,
  HistoryTrendPeriodSelect,
} from "./HistoryTrendChartParts";

/** 支出・収入の期間推移グラフと期間選択を表示する。 */
export function HistoryTrendChart({
  points,
  isLoading = false,
  onPointSelect,
}: {
  points: HistoryTrendPoint[];
  isLoading?: boolean;
  onPointSelect?: (point: HistoryTrendPoint) => void;
}) {
  const theme = useTheme();
  const isCompact = useMediaQuery(theme.breakpoints.down("sm"));
  const chartHeight = isCompact ? 220 : 260;
  const model = buildHistoryTrendChartModel(points);
  // 縦軸の目盛りは幅が固定だと切れるため、目盛りの文字数から幅を決める。
  const yAxisWidth = yAxisWidthForLabels(model.yAxisTickLabels);
  const chartMargin = isCompact
    ? { bottom: 48, left: yAxisWidth, right: 8, top: 16 }
    : { bottom: 42, left: yAxisWidth, right: 12, top: 16 };

  return (
    <Paper className="paper-panel" data-testid="history-trend-chart" elevation={0}>
      <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Typography component="h2" sx={{ mb: 1.5 }} variant="h6">
          期間推移
        </Typography>
        {isLoading ? (
          <HistoryTrendChartLoading height={chartHeight} />
        ) : points.length === 0 || !model.hasData ? (
          <HistoryTrendChartEmpty />
        ) : (
          <>
            <HistoryTrendBarChart
              axisMaxYen={model.axisMaxYen}
              chartHeight={chartHeight}
              chartMargin={chartMargin}
              dataset={model.dataset}
              onPointSelect={onPointSelect}
              points={points}
              theme={theme}
              yAxisWidth={yAxisWidth}
            />
            <HistoryTrendChartLegend />
            {onPointSelect ? (
              <HistoryTrendPeriodSelect onPointSelect={onPointSelect} points={points} />
            ) : null}
          </>
        )}
      </Box>
    </Paper>
  );
}
