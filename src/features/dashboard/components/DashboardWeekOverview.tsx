import { Skeleton, Typography } from "@mui/material";
import { buildDashboardWeekOverview } from "../lib/weekOverview";

type DashboardWeekOverviewProps = {
  count: number;
  currentTotalAmountYen: number;
  hasAnyRecord: boolean;
  isCurrentWeek: boolean;
  latestRecordDate: string | null;
  prevWeekTotalAmountYen: number | null;
  today: string;
  isLoading?: boolean;
};

/** 週間天気の帯の直下に置く、表示中の週の様子を伝える1行の概況文。 */
export function DashboardWeekOverview({
  count,
  currentTotalAmountYen,
  hasAnyRecord,
  isCurrentWeek,
  latestRecordDate,
  prevWeekTotalAmountYen,
  today,
  isLoading = false,
}: DashboardWeekOverviewProps) {
  if (isLoading) {
    return <Skeleton data-testid="dashboard-week-overview-loading" variant="text" width={200} />;
  }

  const overviewText = buildDashboardWeekOverview({
    count,
    currentTotalAmountYen,
    hasAnyRecord,
    isCurrentWeek,
    latestRecordDate,
    prevWeekTotalAmountYen,
    today,
  });

  return (
    <Typography
      data-testid="dashboard-week-overview"
      sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}
      variant="body2"
    >
      {overviewText}
    </Typography>
  );
}
