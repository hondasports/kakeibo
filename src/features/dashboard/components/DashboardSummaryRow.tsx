import type { ReactNode } from "react";
import { Box, Skeleton, Typography } from "@mui/material";
import { AnimatedCounter } from "../../ui";
import { calcPrevWeekRatio, formatPrevWeekRatioWithArrow } from "../../../lib/weekComparison";

type DashboardSummaryRowProps = {
  count: number;
  currentTotalAmountYen: number;
  totalIncomeYen: number;
  isLoading?: boolean;
  prevWeekTotalAmountYen: number | null;
};

function MetricBlock({ children, label }: { children: ReactNode; label: string }) {
  return (
    <Box className="dashboard-summary-metric" sx={{ minWidth: 0 }}>
      <Typography color="text.secondary" variant="body2">
        {label}
      </Typography>
      {children}
    </Box>
  );
}

function MetricValue({
  children,
  prominent = false,
}: {
  children: ReactNode;
  prominent?: boolean;
}) {
  return (
    <Typography
      component="strong"
      sx={{
        display: "block",
        fontVariantNumeric: "tabular-nums",
        fontWeight: 700,
        typography: prominent ? { xs: "h5", md: "h4" } : { xs: "h6", md: "h5" },
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </Typography>
  );
}

function MetricSkeleton({ prominent = false }: { prominent?: boolean }) {
  return <Skeleton height={prominent ? 44 : 32} variant="text" width={96} />;
}

function PrevWeekRateDisplay({
  currentTotalAmountYen,
  isLoading,
  prevWeekTotalAmountYen,
}: {
  currentTotalAmountYen: number;
  isLoading: boolean;
  prevWeekTotalAmountYen: number | null;
}) {
  const ratio = calcPrevWeekRatio(currentTotalAmountYen, prevWeekTotalAmountYen);
  const isIncrease = ratio !== null && ratio > 100;
  const isDecrease = ratio !== null && ratio < 100;
  const valueColor = isIncrease ? "error.main" : isDecrease ? "success.main" : "text.secondary";

  return (
    <MetricBlock label="前週比">
      {isLoading ? (
        <MetricSkeleton />
      ) : (
        <Typography
          component="strong"
          sx={{
            color: valueColor,
            display: "block",
            fontVariantNumeric: "tabular-nums",
            fontWeight: 700,
            typography: { xs: "h6", md: "h5" },
            whiteSpace: "nowrap",
          }}
        >
          {formatPrevWeekRatioWithArrow(ratio)}
        </Typography>
      )}
    </MetricBlock>
  );
}

/** 今週の集計値。箱で囲わず、文字の大きさと太さで強弱を付ける。 */
export function DashboardSummaryRow({
  count,
  currentTotalAmountYen,
  totalIncomeYen,
  isLoading = false,
  prevWeekTotalAmountYen,
}: DashboardSummaryRowProps) {
  return (
    <Box aria-label="今週の集計" className="dashboard-summary-panel" component="section">
      <Box
        className="dashboard-summary-metrics"
        sx={{
          display: "grid",
          gap: { xs: 2, md: 3 },
          gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" },
        }}
      >
        <MetricBlock label="今週の支出">
          {isLoading ? (
            <MetricSkeleton prominent />
          ) : (
            <MetricValue prominent>
              <AnimatedCounter value={currentTotalAmountYen} suffix="円" />
            </MetricValue>
          )}
        </MetricBlock>
        <MetricBlock label="今週の収入">
          {isLoading ? (
            <MetricSkeleton />
          ) : (
            <MetricValue>
              <AnimatedCounter value={totalIncomeYen} suffix="円" />
            </MetricValue>
          )}
        </MetricBlock>
        <MetricBlock label="入力済み">
          {isLoading ? (
            <MetricSkeleton />
          ) : (
            <MetricValue>
              <AnimatedCounter value={count} suffix="件" />
            </MetricValue>
          )}
        </MetricBlock>
        <PrevWeekRateDisplay
          currentTotalAmountYen={currentTotalAmountYen}
          isLoading={isLoading}
          prevWeekTotalAmountYen={prevWeekTotalAmountYen}
        />
      </Box>
    </Box>
  );
}
