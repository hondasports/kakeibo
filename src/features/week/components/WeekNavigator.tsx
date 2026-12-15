import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Box, Button, Stack, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import { formatWeekPeriod } from "../lib/weekNavigation";

type WeekNavigatorProps = {
  weekStartDate: string;
  weekEndDate: string;
  isCurrentWeek: boolean;
  compactOnMobile?: boolean;
  onPreviousWeek: () => void;
  onNextWeek: () => void;
};

export function WeekNavigator({
  weekStartDate,
  weekEndDate,
  isCurrentWeek,
  compactOnMobile = false,
  onPreviousWeek,
  onNextWeek,
}: WeekNavigatorProps) {
  return (
    <Stack
      className={compactOnMobile ? "week-navigator week-navigator--compact" : "week-navigator"}
      direction={compactOnMobile ? "row" : { xs: "column", sm: "row" }}
      spacing={1.5}
      sx={{
        alignItems: compactOnMobile ? "center" : { xs: "stretch", sm: "center" },
        justifyContent: "space-between",
      }}
    >
      <Button
        aria-label="前の週へ"
        disableRipple
        onClick={onPreviousWeek}
        startIcon={compactOnMobile ? <ChevronLeftIcon /> : undefined}
        sx={
          compactOnMobile
            ? {
                ...focusVisibleOutlineSx,
                minWidth: designTokens.size.buttonMinHeightSp,
                px: { xs: 1, sm: 2 },
              }
            : focusVisibleOutlineSx
        }
        variant="outlined"
      >
        <Box component="span" sx={compactOnMobile ? { display: { xs: "none", sm: "inline" } } : {}}>
          前の週へ
        </Box>
      </Button>
      <Typography component="p" sx={{ fontWeight: 700, textAlign: "center" }}>
        {formatWeekPeriod(weekStartDate, weekEndDate)}
      </Typography>
      <Button
        aria-label="次の週へ"
        disableRipple
        disabled={isCurrentWeek}
        endIcon={compactOnMobile ? <ChevronRightIcon /> : undefined}
        onClick={onNextWeek}
        sx={
          compactOnMobile
            ? {
                ...focusVisibleOutlineSx,
                minWidth: designTokens.size.buttonMinHeightSp,
                px: { xs: 1, sm: 2 },
              }
            : focusVisibleOutlineSx
        }
        variant="outlined"
      >
        <Box component="span" sx={compactOnMobile ? { display: { xs: "none", sm: "inline" } } : {}}>
          次の週へ
        </Box>
      </Button>
    </Stack>
  );
}
