import { Typography } from "@mui/material";
import { formatAggregationPeriod } from "../utils/formatAggregationPeriod";

type DashboardPeriodRowProps = {
  weekEndDate: string;
  weekStartDate: string;
};

export function DashboardPeriodRow({ weekEndDate, weekStartDate }: DashboardPeriodRowProps) {
  return (
    <Typography sx={{ color: "text.secondary" }} component="p" variant="body2">
      {formatAggregationPeriod(weekStartDate, weekEndDate)}
    </Typography>
  );
}
