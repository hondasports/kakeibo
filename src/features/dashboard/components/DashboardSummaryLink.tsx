import { Link } from "react-router-dom";
import { Button } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutline } from "../../ui";

type DashboardSummaryLinkProps = {
  weekStartDate: string;
};

export function DashboardSummaryLink({ weekStartDate }: DashboardSummaryLinkProps) {
  return (
    <Button
      component={Link}
      sx={{
        justifyContent: "flex-start",
        minHeight: designTokens.size.buttonMinHeightSp,
        px: { xs: 0, sm: 1 },
        width: { xs: "100%", sm: "auto" },
        "&:focus-visible": focusVisibleOutline,
      }}
      to={`/weeks/${weekStartDate}`}
      variant="text"
    >
      今週のサマリーを見る
    </Button>
  );
}
