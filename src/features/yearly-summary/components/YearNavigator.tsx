import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Box, Button, Stack } from "@mui/material";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import dayjs, { type Dayjs } from "dayjs";
import { useReducedMotion } from "framer-motion";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import { applyPickedYear, formatYearLabel, normalizeYear } from "../lib/yearNavigation";

type YearNavigatorProps = {
  year: string;
  currentYear: string;
  onPreviousYear: () => void;
  onNextYear: () => void;
  onCurrentYear: () => void;
  onYearChange: (year: string) => void;
};

export function YearNavigator({
  year,
  currentYear,
  onPreviousYear,
  onNextYear,
  onCurrentYear,
  onYearChange,
}: YearNavigatorProps) {
  const normalizedYear = normalizeYear(year);
  const normalizedCurrentYear = normalizeYear(currentYear);
  const yearLabel = normalizedYear ? formatYearLabel(normalizedYear) : "年";
  // MUI 既定の「日付を選択してください…」は日付の選択を指すため、年を選ぶ操作だと分かる名前にする。
  const pickerButtonLabel = normalizedYear
    ? `表示する年を選ぶ（現在: ${yearLabel}）`
    : "表示する年を選ぶ";
  const shouldReduceMotion = useReducedMotion() ?? false;
  const stateTransition = shouldReduceMotion
    ? "none"
    : `color ${designTokens.motion.duration.short}ms var(--motion-easing-standard), background-color ${designTokens.motion.duration.short}ms var(--motion-easing-standard), border-color ${designTokens.motion.duration.short}ms var(--motion-easing-standard)`;

  const handlePickerChange = (value: Dayjs | null) => {
    applyPickedYear(value, onYearChange);
  };

  return (
    <Stack
      className="year-navigator"
      direction="row"
      spacing={{ xs: 0.5, sm: 1.5 }}
      sx={{ alignItems: "center", justifyContent: "space-between" }}
    >
      <Button
        aria-label="前年へ"
        disableRipple
        onClick={onPreviousYear}
        startIcon={<ChevronLeftIcon />}
        sx={{
          ...focusVisibleOutlineSx,
          minWidth: { xs: designTokens.size.buttonMinHeightSp, sm: 112 },
          px: { xs: 1, sm: 2 },
          transition: stateTransition,
        }}
        variant="outlined"
      >
        <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
          前年
        </Box>
      </Button>

      <DatePicker
        format="YYYY年"
        maxDate={normalizedCurrentYear ? dayjs(`${normalizedCurrentYear}-01-01`) : undefined}
        onChange={handlePickerChange}
        openTo="year"
        slotProps={{
          field: {
            "aria-label": `${yearLabel}を選択`,
          },
          openPickerButton: {
            "aria-label": pickerButtonLabel,
            disableRipple: true,
            sx: {
              ...focusVisibleOutlineSx,
              transition: stateTransition,
            },
          },
          textField: {
            sx: {
              minWidth: { xs: 120, sm: 140 },
              "& .MuiInputBase-root": {
                backgroundColor: "background.paper",
                minHeight: {
                  xs: designTokens.size.buttonMinHeightSp,
                  sm: designTokens.size.inputMinHeight,
                },
              },
              "& .MuiInputBase-input": {
                fontVariantNumeric: "tabular-nums",
              },
            },
          },
          popper: {
            transition: !shouldReduceMotion,
            sx: {
              "& .MuiPaper-root": {
                border: "1px solid",
                borderColor: "divider",
                boxShadow: "none",
              },
            },
          },
          yearButton: {
            sx: {
              ...(focusVisibleOutlineSx as object),
              borderRadius: designTokens.radius.sm,
              "&.MuiYearCalendar-selected": {
                backgroundColor: "transparent",
                boxShadow: "inset 0 -2px 0 0 currentColor",
                color: "primary.dark",
                fontWeight: 700,
                "&:focus, &:hover": {
                  backgroundColor: "var(--color-surface-sunken)",
                },
              },
            },
          },
        }}
        value={normalizedYear ? dayjs(`${normalizedYear}-01-01`) : null}
        views={["year"]}
      />

      <Button
        aria-label="今年へ"
        disableRipple
        disabled={year === currentYear}
        onClick={onCurrentYear}
        sx={{
          ...focusVisibleOutlineSx,
          minWidth: { xs: designTokens.size.buttonMinHeightSp, sm: 80 },
          px: { xs: 0.5, sm: 2 },
          transition: stateTransition,
        }}
        variant="outlined"
      >
        <Box component="span" sx={{ display: "inline", whiteSpace: "nowrap" }}>
          今年
        </Box>
      </Button>

      <Button
        aria-label="次年へ"
        disableRipple
        disabled={year === currentYear}
        endIcon={<ChevronRightIcon />}
        onClick={onNextYear}
        sx={{
          ...focusVisibleOutlineSx,
          minWidth: { xs: designTokens.size.buttonMinHeightSp, sm: 112 },
          px: { xs: 1, sm: 2 },
          transition: stateTransition,
        }}
        variant="outlined"
      >
        <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
          次年
        </Box>
      </Button>
    </Stack>
  );
}
