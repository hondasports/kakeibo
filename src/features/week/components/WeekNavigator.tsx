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
  onCurrentWeek?: () => void;
  onPreviousWeek: () => void;
  onNextWeek: () => void;
};

export function WeekNavigator({
  weekStartDate,
  weekEndDate,
  isCurrentWeek,
  compactOnMobile = false,
  onCurrentWeek,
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
      {!isCurrentWeek && onCurrentWeek ? (
        <Stack spacing={0.25} sx={{ alignItems: "center", minWidth: 0 }}>
          <Typography component="p" sx={{ fontWeight: 700, textAlign: "center" }}>
            {formatWeekPeriod(weekStartDate, weekEndDate)}
          </Typography>
          <Button
            onClick={onCurrentWeek}
            size="small"
            sx={{ ...focusVisibleOutlineSx, minWidth: 0, px: 1, py: 0.25 }}
            variant="text"
          >
            今週へ戻る
          </Button>
        </Stack>
      ) : (
        <Typography component="p" sx={{ fontWeight: 700, textAlign: "center" }}>
          {formatWeekPeriod(weekStartDate, weekEndDate)}
        </Typography>
      )}
      <Button
        aria-label="次の週へ"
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
