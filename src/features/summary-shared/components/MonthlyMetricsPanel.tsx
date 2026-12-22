import { LinearProgress, Stack, Typography } from "@mui/material";
import { formatSignedYen, formatYen } from "../../../../lib/domain/common/currency";
import { monthlyBudgetProgress } from "../../../../lib/domain/groups/monthlyBudget";
import { SummaryStat, SummaryStatGrid } from "../../ui";
import { SummarySurfaceFrame, type SummarySurface } from "./SummarySurface";

export function MonthlyMetricsPanel({
  isLoading,
  monthlyBudgetYen,
  netAmountYen,
  scopeLabel,
  showBudget = false,
  totalAmountYen,
  totalIncomeYen,
  dataTestId,
  surface,
}: {
  isLoading: boolean;
  monthlyBudgetYen?: number;
  netAmountYen: number;
  scopeLabel?: string;
  // 予算の消化率・残額は「今月」を表示しているときだけ出す（過去月には出さない）
  showBudget?: boolean;
  totalAmountYen: number;
  totalIncomeYen: number;
  dataTestId?: string;
  surface?: SummarySurface;
}) {
  return (
    <SummarySurfaceFrame
      className="monthly-summary-metrics"
      contentSx={{ p: { xs: 2, sm: 2.5 } }}
      dataTestId={dataTestId}
      surface={surface}
    >
      {scopeLabel && (
        <Typography sx={{ color: "text.secondary", display: "block", mb: 1 }} variant="caption">
          {scopeLabel}
        </Typography>
      )}
      <SummaryStatGrid>
        <SummaryStat
          isLoading={isLoading}
          label="支出"
          prominent
          value={formatYen(totalAmountYen)}
        />
        <SummaryStat
          color="success.main"
          isLoading={isLoading}
          label="収入"
          value={formatYen(totalIncomeYen)}
        />
        <SummaryStat
          color={netAmountYen < 0 ? "error.main" : "success.main"}
          isLoading={isLoading}
          label="収支"
          value={formatSignedYen(netAmountYen)}
        />
      </SummaryStatGrid>
      {!isLoading && showBudget && monthlyBudgetYen !== undefined && (
        <MonthlyBudgetStrip budgetYen={monthlyBudgetYen} spentYen={totalAmountYen} />
      )}
    </SummarySurfaceFrame>
  );
}

/** 月予算に対する消化率と残額。今月・予算設定済みのときのみ表示する。 */
function MonthlyBudgetStrip({ budgetYen, spentYen }: { budgetYen: number; spentYen: number }) {
  const { remainingYen, usedPercent } = monthlyBudgetProgress(budgetYen, spentYen);
  const over = remainingYen < 0;
  return (
    <Stack aria-label="月予算" spacing={0.75} sx={{ mt: 2 }}>
      <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between" }}>
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          月予算 {formatYen(budgetYen)} のうち {usedPercent}% 使用
        </Typography>
        <Typography
          color={over ? "error.main" : "text.secondary"}
          sx={{ fontWeight: over ? 700 : 400 }}
          variant="body2"
        >
          {over ? `${formatYen(-remainingYen)} 超過` : `残り ${formatYen(remainingYen)}`}
        </Typography>
      </Stack>
      <LinearProgress
        aria-label="予算消化率"
        color={over ? "error" : usedPercent >= 80 ? "warning" : "primary"}
        value={Math.min(usedPercent, 100)}
        variant="determinate"
      />
    </Stack>
  );
}
