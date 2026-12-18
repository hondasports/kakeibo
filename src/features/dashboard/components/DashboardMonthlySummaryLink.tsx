import { api } from "../../../../convex/_generated/api";
import { useQuery } from "convex/react";
import { Box, Button, Typography } from "@mui/material";
import { Link } from "react-router-dom";
import { formatYen } from "../../../../lib/domain/common/currency";
import { monthlyBudgetProgress } from "../../../../lib/domain/groups/monthlyBudget";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutline } from "../../ui";

function DashboardMonthlyBudgetStatus({ month }: { month: string }) {
  const myGroup = useQuery(api.groups.queries.getMyGroup);
  const monthSummary = useQuery(api.receipts.summaries.getMonthSummaryWithCategories, { month });
  const budgetYen = myGroup?.monthlyBudgetYen;
  const spentYen = monthSummary?.totalAmountYen;
  const progress =
    budgetYen != null && spentYen !== undefined ? monthlyBudgetProgress(budgetYen, spentYen) : null;

  if (progress === null) {
    return null;
  }

  return (
    <Typography
      aria-label="月予算の状況"
      color={progress.remainingYen < 0 ? "error.main" : "text.secondary"}
      sx={{ mt: 0.25, textAlign: { xs: "center", sm: "left" } }}
      variant="caption"
    >
      {progress.remainingYen < 0
        ? `月予算を ${formatYen(-progress.remainingYen)} 超過しています`
        : `月予算の残りは ${formatYen(progress.remainingYen)} です（${progress.usedPercent}% 使用）`}
    </Typography>
  );
}

export function DashboardMonthlySummaryLink({ month }: { month: string }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Button
        component={Link}
        sx={{
          justifyContent: "flex-start",
          minHeight: designTokens.size.buttonMinHeightSp,
          px: { xs: 0, sm: 1 },
          width: { xs: "100%", sm: "auto" },
          "&:focus-visible": focusVisibleOutline,
        }}
        to={`/months/${month}`}
        variant="text"
      >
        今月の月次サマリーを見る
      </Button>
      <DashboardMonthlyBudgetStatus month={month} />
    </Box>
  );
}
