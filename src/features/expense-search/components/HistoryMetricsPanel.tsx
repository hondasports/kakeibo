import { formatSignedYen, formatYen } from "../../../../lib/domain/common/currency";
import { SummaryStat, SummaryStatGrid } from "../../ui";
import { ExpenseSearchSection } from "./ExpenseSearchSection";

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
      <SummaryStatGrid>
        <SummaryStat
          detail={`${expenseCount}件の合計`}
          label="支出"
          prominent
          value={formatYen(totalExpenseYen)}
        />
        <SummaryStat
          color="success.main"
          detail={`${incomeCount}件`}
          label="収入"
          value={formatYen(totalIncomeYen)}
        />
        <SummaryStat
          color={netAmountYen < 0 ? "error.main" : "success.main"}
          detail="収入 − 支出"
          label="収支"
          value={formatSignedYen(netAmountYen)}
        />
        <SummaryStat
          detail={`支出${expenseCount}・収入${incomeCount}`}
          label="該当件数"
          value={`${totalCount}件`}
        />
      </SummaryStatGrid>
    </ExpenseSearchSection>
  );
}
