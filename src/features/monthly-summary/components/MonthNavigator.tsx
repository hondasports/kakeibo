import { useRef } from "react";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Box, Button, Stack } from "@mui/material";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import dayjs, { type Dayjs } from "dayjs";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import { formatMonthLabel, normalizeMonth } from "../../../../lib/domain/common/month";

type MonthPickerView = "year" | "month";

type MonthNavigatorProps = {
  month: string;
  currentMonth: string;
  onPreviousMonth: () => void;
  onNextMonth: () => void;
  onCurrentMonth: () => void;
  onMonthChange: (month: string) => void;
};

/** 月移動buttonのresponsive labelを表示する。 */
function MonthNavigationButton({
  ariaLabel,
  disabled,
  endIcon,
  label,
  minWidth,
  onClick,
  showLabelOnXs = false,
  startIcon,
}: {
  ariaLabel: string;
  disabled?: boolean;
  endIcon?: React.ReactNode;
  label: string;
  minWidth: { xs: number | string; sm: number };
  onClick: () => void;
  showLabelOnXs?: boolean;
  startIcon?: React.ReactNode;
}) {
  return (
    <Button
      aria-label={ariaLabel}
      disabled={disabled}
      endIcon={endIcon}
      onClick={onClick}
      startIcon={startIcon}
      sx={{ ...focusVisibleOutlineSx, minWidth, px: { xs: showLabelOnXs ? 0.5 : 1, sm: 2 } }}
      variant="outlined"
    >
      <Box
        component="span"
        sx={{
          display: showLabelOnXs ? "inline" : { xs: "none", sm: "inline" },
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </Box>
    </Button>
  );
}

/** 表示月をyear/month pickerで選択する。 */
function MonthPicker({
  monthLabel,
  normalizedCurrentMonth,
  normalizedMonth,
  onMonthChange,
  pickerButtonLabel,
  pickerViewRef,
}: {
  monthLabel: string;
  normalizedCurrentMonth: string | null;
  normalizedMonth: string | null;
  onMonthChange: (month: string) => void;
  pickerButtonLabel: string;
  pickerViewRef: React.RefObject<MonthPickerView>;
}) {
  const handlePickerChange = (value: Dayjs | null) => {
    if (value === null || !value.isValid() || pickerViewRef.current !== "month") {
      return;
    }
    onMonthChange(value.format("YYYY-MM"));
  };

  return (
    <DatePicker
      format="YYYY年M月"
      maxDate={normalizedCurrentMonth ? dayjs(`${normalizedCurrentMonth}-01`) : undefined}
      onChange={handlePickerChange}
      openTo="month"
      slotProps={{
        field: {
          "aria-label": `${monthLabel}を選択`,
        },
        openPickerButton: {
          "aria-label": pickerButtonLabel,
        },
        textField: {
          sx: {
            minWidth: { xs: 148, sm: 172 },
            "& .MuiInputBase-root": {
              backgroundColor: "background.paper",
            },
          },
        },
        popper: {
          sx: {
            "& .MuiPaper-root": {
              border: "1px solid",
              borderColor: "divider",
            },
          },
        },
      }}
      value={normalizedMonth ? dayjs(`${normalizedMonth}-01`) : null}
      views={["year", "month"]}
      onViewChange={(view) => {
        if (view === "year" || view === "month") {
          pickerViewRef.current = view;
        }
      }}
    />
  );
}

export function MonthNavigator({
  month,
  currentMonth,
  onPreviousMonth,
  onNextMonth,
  onCurrentMonth,
  onMonthChange,
}: MonthNavigatorProps) {
  const pickerViewRef = useRef<MonthPickerView>("month");
  const normalizedMonth = normalizeMonth(month);
  const normalizedCurrentMonth = normalizeMonth(currentMonth);
  const monthLabel = normalizedMonth ? formatMonthLabel(normalizedMonth) : "年月";
  // MUI 既定の「日付を選択してください…」は日付の選択を指すため、月を選ぶ操作だと分かる名前にする。
  const pickerButtonLabel = normalizedMonth
    ? `表示する月を選ぶ（現在: ${monthLabel}）`
    : "表示する月を選ぶ";

  return (
    <Stack
      className="month-navigator"
      direction="row"
      spacing={{ xs: 0.5, sm: 1.5 }}
      sx={{ alignItems: "center", justifyContent: "space-between" }}
    >
      <MonthNavigationButton
        ariaLabel="前月へ"
        label="前月"
        minWidth={{ xs: designTokens.size.buttonMinHeightSp, sm: 112 }}
        onClick={onPreviousMonth}
        startIcon={<ChevronLeftIcon />}
      />

      <MonthPicker
        monthLabel={monthLabel}
        normalizedCurrentMonth={normalizedCurrentMonth}
        normalizedMonth={normalizedMonth}
        onMonthChange={onMonthChange}
        pickerButtonLabel={pickerButtonLabel}
        pickerViewRef={pickerViewRef}
      />

      <MonthNavigationButton
        ariaLabel="今月へ"
        disabled={month === currentMonth}
        label="今月"
        minWidth={{ xs: designTokens.size.buttonMinHeightSp, sm: 80 }}
        onClick={onCurrentMonth}
        showLabelOnXs
      />

      <MonthNavigationButton
        ariaLabel="次月へ"
        disabled={month === currentMonth}
        endIcon={<ChevronRightIcon />}
        label="次月"
        minWidth={{ xs: designTokens.size.buttonMinHeightSp, sm: 112 }}
        onClick={onNextMonth}
      />
    </Stack>
  );
}
