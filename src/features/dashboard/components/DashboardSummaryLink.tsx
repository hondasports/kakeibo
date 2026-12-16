import { Link } from "react-router-dom";
import { Button } from "@mui/material";

type DashboardSummaryLinkProps = {
  weekStartDate: string;
};

export function DashboardSummaryLink({ weekStartDate }: DashboardSummaryLinkProps) {
  return (
    <Button
      component={Link}
      disableRipple
      sx={{
        justifyContent: "flex-start",
        minHeight: 44,
        px: { xs: 0, sm: 1 },
        width: { xs: "100%", sm: "auto" },
        "&:focus-visible": {
          outline: "2px solid",
          outlineColor: "primary.main",
          outlineOffset: "2px",
        },
      }}
      to={`/weeks/${weekStartDate}`}
      variant="text"
    >
      今週のサマリーを見る
    </Button>
  );
}
