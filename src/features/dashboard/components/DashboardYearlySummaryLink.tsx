import { Button } from "@mui/material";
import { Link } from "react-router-dom";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutline } from "../../ui";

export function DashboardYearlySummaryLink({ year }: { year: string }) {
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
      to={`/years/${year}`}
      variant="text"
    >
      今年の年次サマリーを見る
    </Button>
  );
}
