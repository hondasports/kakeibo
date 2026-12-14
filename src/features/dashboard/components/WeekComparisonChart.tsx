import { Box, Skeleton, Stack, Typography } from "@mui/material";
import {
  calcPrevWeekDiff,
  calcPrevWeekRate,
  formatPrevWeekDiff,
  formatPrevWeekRate,
} from "../../../lib/weekComparison";
import { formatYen } from "../../../../lib/domain/common/currency";

type WeekComparisonChartProps = {
  currentTotalAmountYen: number;
  prevWeekTotalAmountYen: number | null;
  isLoading?: boolean;
};

function formatDiffSummary(diff: number | null, rate: number | null): string {
  if (diff === null) {
    return "前週データなし";
  }
  const diffText = formatPrevWeekDiff(diff);
  if (rate === null) {
    return `前週より ${diffText}`;
  }
  return `前週より ${formatPrevWeekRate(rate)}（差額 ${diffText}）`;
}

function hasComparisonData(
  currentTotalAmountYen: number,
  prevWeekTotalAmountYen: number | null,
): boolean {
  return (
    currentTotalAmountYen > 0 || (prevWeekTotalAmountYen !== null && prevWeekTotalAmountYen > 0)
  );
}

type ComparisonBar = {
  amount: number;
  label: string;
  tone: "current" | "previous";
};

function barSizePercent(amount: number, maxAmount: number): number {
  if (maxAmount <= 0 || amount <= 0) {
    return 0;
  }
  return (amount / maxAmount) * 100;
}

function ComparisonBars({
  ariaLabel,
  bars,
  maxAmount,
}: {
  ariaLabel: string;
  bars: ComparisonBar[];
  maxAmount: number;
}) {
  return (
    <Box aria-label={ariaLabel} className="dashboard-comparison-grid" role="img">
      {bars.map((bar) => {
        const widthPercent = barSizePercent(bar.amount, maxAmount);
        const barWidth = widthPercent > 0 ? `max(${widthPercent}%, 3px)` : "0";
        return (
          <Box key={bar.label} className="dashboard-comparison-grid-item">
            <Typography
              className="dashboard-comparison-bar-label"
              color="text.secondary"
              variant="body2"
            >
              {bar.label}
            </Typography>
            <Box className="dashboard-comparison-bar-track-horizontal">
              <Box
                className={`dashboard-comparison-bar dashboard-comparison-bar--horizontal dashboard-comparison-bar--${bar.tone}`}
                sx={{ width: barWidth }}
              />
            </Box>
            <Typography className="dashboard-comparison-bar-amount" variant="body2">
              {formatYen(bar.amount)}
            </Typography>
          </Box>
        );
      })}
    </Box>
  );
}

function ComparisonHeading() {
  return (
    <Typography color="text.secondary" component="h2" sx={{ fontWeight: 700 }} variant="body2">
      前週との比較
    </Typography>
  );
}

/** 前週比の補助表示。週間天気の帯を主役にするため、細い横棒と1行の差分に縮める。 */
export function WeekComparisonChart({
  currentTotalAmountYen,
  prevWeekTotalAmountYen,
  isLoading = false,
}: WeekComparisonChartProps) {
  const diff = calcPrevWeekDiff(currentTotalAmountYen, prevWeekTotalAmountYen);
  const rate = calcPrevWeekRate(currentTotalAmountYen, prevWeekTotalAmountYen);
  const diffSummary = formatDiffSummary(diff, rate);

  if (isLoading) {
    return (
      <Box data-testid="week-comparison-loading">
        <ComparisonHeading />
        <Skeleton height={48} variant="text" />
      </Box>
    );
  }

  if (
    prevWeekTotalAmountYen === null ||
    !hasComparisonData(currentTotalAmountYen, prevWeekTotalAmountYen)
  ) {
    const emptyMessage =
      prevWeekTotalAmountYen === null
        ? "前週との比較データがあると表示されます"
        : "今週・前週とも支出はまだありません";
    return (
      <Box data-testid="week-comparison-empty">
        <ComparisonHeading />
        <Typography color="text.secondary" variant="caption">
          {emptyMessage}
        </Typography>
      </Box>
    );
  }

  const bars: ComparisonBar[] = [
    { amount: prevWeekTotalAmountYen, label: "前週", tone: "previous" },
    { amount: currentTotalAmountYen, label: "今週", tone: "current" },
  ];

  const maxAmount = Math.max(...bars.map((bar) => bar.amount), 1);
  const comparisonAriaLabel = `前週との比較グラフ。前週 ${formatYen(
    prevWeekTotalAmountYen,
  )}、今週 ${formatYen(currentTotalAmountYen)}、${diffSummary}`;

  return (
    <Box data-testid="week-comparison-chart" sx={{ minWidth: 0 }}>
      <Stack spacing={1}>
        <Stack
          direction="row"
          spacing={1.5}
          sx={{ alignItems: "baseline", flexWrap: "wrap", justifyContent: "space-between" }}
        >
          <ComparisonHeading />
          <Typography sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 700 }} variant="body2">
            {diffSummary}
          </Typography>
        </Stack>
        <ComparisonBars ariaLabel={comparisonAriaLabel} bars={bars} maxAmount={maxAmount} />
      </Stack>
    </Box>
  );
}
