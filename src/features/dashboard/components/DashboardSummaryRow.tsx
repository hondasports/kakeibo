import { Box } from "@mui/material";
import { AnimatedCounter, SummaryStat, SummaryStatGrid } from "../../ui";
import { calcPrevWeekRatio } from "../../../../lib/domain/week/comparison";
import { formatPrevWeekRatioWithArrow } from "../lib/prevWeekRatio";

type DashboardSummaryRowProps = {
  count: number;
  currentTotalAmountYen: number;
  totalIncomeYen: number;
  isLoading?: boolean;
  prevWeekTotalAmountYen: number | null;
};

/** 今週の集計値。箱で囲わず、文字の大きさと太さで強弱を付ける。 */
export function DashboardSummaryRow({
  count,
  currentTotalAmountYen,
  totalIncomeYen,
  isLoading = false,
  prevWeekTotalAmountYen,
}: DashboardSummaryRowProps) {
  const ratio = calcPrevWeekRatio(currentTotalAmountYen, prevWeekTotalAmountYen);
  const prevWeekColor =
    ratio !== null && ratio > 100
      ? "error.main"
      : ratio !== null && ratio < 100
        ? "success.main"
        : "text.secondary";

  return (
    <Box aria-label="今週の集計" className="dashboard-summary-panel" component="section">
      <SummaryStatGrid>
        <SummaryStat
          className="dashboard-summary-metric"
          isLoading={isLoading}
          label="今週の支出"
          prominent
          value={<AnimatedCounter suffix="円" value={currentTotalAmountYen} />}
        />
        <SummaryStat
          className="dashboard-summary-metric"
          isLoading={isLoading}
          label="今週の収入"
          value={<AnimatedCounter suffix="円" value={totalIncomeYen} />}
        />
        <SummaryStat
          className="dashboard-summary-metric"
          isLoading={isLoading}
          label="入力済み"
          value={<AnimatedCounter suffix="件" value={count} />}
        />
        <SummaryStat
          className="dashboard-summary-metric"
          color={prevWeekColor}
          isLoading={isLoading}
          label="前週比"
          muted={ratio === null}
          value={formatPrevWeekRatioWithArrow(ratio)}
        />
      </SummaryStatGrid>
    </Box>
  );
}
