import { Box, Stack, Typography } from "@mui/material";
import { formatSignedYen, formatYen } from "../../../../lib/domain/common/currency";
import { ExpenseSearchSection } from "./ExpenseSearchSection";

function Metric({
  label,
  value,
  detail,
  tone = "default",
}: {
  label: string;
  value: string;
  detail: string;
  tone?: "default" | "good" | "warning";
}) {
  const color =
    tone === "good" ? "success.main" : tone === "warning" ? "error.main" : "text.primary";

  return (
    <Stack aria-label={label} data-metric={label} role="group" spacing={0.5} sx={{ minWidth: 0 }}>
      <Typography color="text.secondary" variant="body2">
        {label}
      </Typography>
      <Typography
        color={color}
        component="strong"
        sx={{
          display: "block",
          fontVariantNumeric: "tabular-nums",
          fontWeight: 700,
          overflowWrap: "anywhere",
          typography: { xs: "h5", md: "h4" },
        }}
      >
        {value}
      </Typography>
      <Typography
        color="text.secondary"
        sx={{ fontVariantNumeric: "tabular-nums" }}
        variant="caption"
      >
        {detail}
      </Typography>
    </Stack>
  );
}

export function HistoryMetricsPanel({
  totalCount,
  expenseCount,
  incomeCount,
  totalExpenseYen,
  totalIncomeYen,
  netAmountYen,
  periodLabel,
  truncated = false,
}: {
  totalCount: number;
  expenseCount: number;
  incomeCount: number;
  totalExpenseYen: number;
  totalIncomeYen: number;
  netAmountYen: number;
  periodLabel?: string;
  truncated?: boolean;
}) {
  return (
    <ExpenseSearchSection
      className="history-search-metrics"
      description={
        periodLabel !== undefined
          ? `対象期間: ${periodLabel}${truncated ? "（先頭の一部を集計）" : ""}`
          : undefined
      }
      title="結果の概要"
    >
      <Box
        sx={{
          display: "grid",
          gap: { xs: 2, md: 3 },
          gridTemplateColumns: {
            xs: "repeat(2, minmax(0, 1fr))",
            md: "repeat(4, minmax(0, 1fr))",
          },
        }}
      >
        <Metric
          detail={`支出${expenseCount}・収入${incomeCount}`}
          label="該当件数"
          value={`${totalCount}件`}
        />
        <Metric
          detail={`${expenseCount}件の合計`}
          label="支出"
          value={formatYen(totalExpenseYen)}
        />
        <Metric
          detail={`${incomeCount}件`}
          label="収入"
          tone="good"
          value={formatYen(totalIncomeYen)}
        />
        <Metric
          detail="収入 − 支出"
          label="差引"
          tone={netAmountYen < 0 ? "warning" : "good"}
          value={formatSignedYen(netAmountYen)}
        />
      </Box>
    </ExpenseSearchSection>
  );
}
