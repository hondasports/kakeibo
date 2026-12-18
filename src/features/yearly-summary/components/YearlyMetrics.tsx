import { Box, Typography } from "@mui/material";
import { formatSignedYen, formatYen } from "../../../../lib/domain/common/currency";
import { SummaryStat, SummaryStatGrid } from "../../ui";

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
      <SummaryStatGrid>
        <SummaryStat
          isLoading={isLoading}
          label="支出"
          prominent
          staticSkeleton
          value={formatYen(totalAmountYen)}
        />
        <SummaryStat
          color="success.main"
          isLoading={isLoading}
          label="収入"
          staticSkeleton
          value={formatYen(totalIncomeYen)}
        />
        <SummaryStat
          color={netAmountYen < 0 ? "error.main" : "success.main"}
          isLoading={isLoading}
          label="収支"
          staticSkeleton
          value={formatSignedYen(netAmountYen)}
        />
      </SummaryStatGrid>
    </Box>
  );
}
