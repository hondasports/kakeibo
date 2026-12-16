import type { ReactNode } from "react";
import { Box, Skeleton, Typography } from "@mui/material";
import { formatSignedYen, formatYen } from "../../../../lib/domain/common/currency";

function MetricBlock({ children, label }: { children: ReactNode; label: string }) {
  return (
    <Box aria-label={label} data-metric={label} role="group" sx={{ minWidth: 0 }}>
      <Typography color="text.secondary" variant="body2">
        {label}
      </Typography>
      {children}
    </Box>
  );
}

function MetricValue({
  children,
  color = "text.primary",
  prominent = false,
}: {
  children: ReactNode;
  color?: string;
  prominent?: boolean;
}) {
  return (
    <Typography
      color={color}
      component="strong"
      sx={{
        display: "block",
        fontVariantNumeric: "tabular-nums",
        fontWeight: 700,
        overflowWrap: "anywhere",
        typography: prominent ? { xs: "h5", md: "h4" } : { xs: "h6", md: "h5" },
      }}
    >
      {children}
    </Typography>
  );
}

function MetricSkeleton() {
  return (
    <Skeleton
      animation={false}
      data-testid="yearly-metric-skeleton"
      height={44}
      variant="text"
      width={112}
    />
  );
}

export function YearlyMetrics({
  isLoading,
  netAmountYen,
  totalAmountYen,
  totalIncomeYen,
}: {
  isLoading: boolean;
  netAmountYen: number;
  totalAmountYen: number;
  totalIncomeYen: number;
}) {
  return (
    <Box aria-labelledby="yearly-metrics-heading" component="section">
      <Typography component="h2" id="yearly-metrics-heading" sx={{ mb: 1 }} variant="h6">
        年間の収支
      </Typography>
      <Box
        sx={{
          display: "grid",
          gap: { xs: 1.5, md: 3 },
          gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))" },
          "& > [data-metric='支出']": {
            gridColumn: { xs: "1 / -1", md: "auto" },
          },
        }}
      >
        <MetricBlock label="支出">
          {isLoading ? (
            <MetricSkeleton />
          ) : (
            <MetricValue prominent>{formatYen(totalAmountYen)}</MetricValue>
          )}
        </MetricBlock>
        <MetricBlock label="収入">
          {isLoading ? (
            <MetricSkeleton />
          ) : (
            <MetricValue color="success.main">{formatYen(totalIncomeYen)}</MetricValue>
          )}
        </MetricBlock>
        <MetricBlock label="収支">
          {isLoading ? (
            <MetricSkeleton />
          ) : (
            <MetricValue color={netAmountYen < 0 ? "error.main" : "success.main"}>
              {formatSignedYen(netAmountYen)}
            </MetricValue>
          )}
        </MetricBlock>
      </Box>
    </Box>
  );
}
