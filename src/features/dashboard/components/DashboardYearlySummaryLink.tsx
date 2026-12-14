import { Button } from "@mui/material";
import { Link } from "react-router-dom";

export function DashboardYearlySummaryLink({ year }: { year: string }) {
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
      to={`/years/${year}`}
      variant="text"
    >
      今年の年次サマリーを見る
    </Button>
  );
}
