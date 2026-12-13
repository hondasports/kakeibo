import { alpha, type Theme } from "@mui/material/styles";
import { Box, ButtonBase, Stack, Typography, useTheme } from "@mui/material";
import { formatJapaneseDate } from "../../../utils/date";
import { designTokens } from "../../../designTokens";
import { formatYen, formatYenCompact } from "../../../../lib/domain/common/currency";
import {
  CALENDAR_WEEKDAY_LABELS,
  EXPENSE_INTENSITY_ALPHA,
  getExpenseCellTextColor,
  getExpenseIntensity,
  isFutureCalendarDate,
  type MonthlyCalendarDay,
} from "../utils/monthlySpendingCalendar";

function LegendItem({
  backgroundColor,
  borderColor,
  label,
}: {
  backgroundColor: string;
  borderColor?: string;
  label: string;
}) {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
      <Box
        aria-hidden
        sx={{
          backgroundColor,
          border: borderColor ? `2px solid ${borderColor}` : undefined,
          borderRadius: 1,
          height: 14,
          width: 14,
        }}
      />
      <Typography color="text.secondary" variant="caption">
        {label}
      </Typography>
    </Stack>
  );
}

/** 支出カレンダーの説明と色凡例を表示する。 */
export function MonthlySpendingCalendarHeader({ monthLabel }: { monthLabel: string }) {
  const theme = useTheme();
  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      spacing={{ xs: 1, sm: 2 }}
      sx={{ alignItems: { xs: "flex-start", sm: "center" }, justifyContent: "space-between" }}
    >
      <Stack spacing={0.25}>
        <Typography component="h2" variant="h6">
          支出カレンダー
        </Typography>
        <Typography color="text.secondary" variant="body2">
          {monthLabel}の支出日を色の濃さで確認できます
        </Typography>
      </Stack>
      <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", rowGap: 0.5 }}>
        <LegendItem
          backgroundColor={alpha(theme.palette.primary.main, 0.38)}
          label="支出額の濃さ"
        />
        <LegendItem
          backgroundColor={alpha(theme.palette.success.main, 0.2)}
          borderColor={theme.palette.success.main}
          label="収入あり"
        />
      </Stack>
    </Stack>
  );
}

/** 曜日見出し行を表示する。 */
export function MonthlyCalendarWeekdayRow() {
  return (
    <Box
      role="row"
      sx={{
        display: "grid",
        gap: 0.75,
        gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
      }}
    >
      {CALENDAR_WEEKDAY_LABELS.map((label) => (
        <Typography
          align="center"
          color={label === "日" ? "error.main" : label === "土" ? "primary.main" : "text.secondary"}
          component="span"
          key={label}
          role="columnheader"
          sx={{ fontWeight: 700, py: 0.25 }}
          variant="caption"
        >
          {label}
        </Typography>
      ))}
    </Box>
  );
}

// 今日より後で記録が無い日は、支出が無いのか未来だから空なのかを読み上げ名で区別する。記録がある未来の日は今日以前と同じ形にする。
function getDayLabel(day: MonthlyCalendarDay, isUnrecordedFuture: boolean): string {
  if (isUnrecordedFuture) {
    return `${formatJapaneseDate(day.date)}（これからの日）`;
  }
  const expenseLabel = day.expenseAmountYen > 0 ? formatYen(day.expenseAmountYen) : "なし";
  const incomeLabel = day.incomeAmountYen > 0 ? formatYen(day.incomeAmountYen) : "なし";
  return `${formatJapaneseDate(day.date)}、支出${expenseLabel}、収入${incomeLabel}`;
}

function getCellBackgroundColor(intensity: number, primaryColor: string): string {
  return intensity === 0
    ? "var(--color-surface-panel)"
    : alpha(primaryColor, EXPENSE_INTENSITY_ALPHA[intensity]);
}

/** 日付cellの選択・未来日・収入状態を導出する。 */
function deriveCalendarDayCellState({
  day,
  maxExpenseAmountYen,
  selectedDate,
  today,
}: {
  day: MonthlyCalendarDay;
  maxExpenseAmountYen: number;
  selectedDate?: string | null;
  today: string;
}) {
  const intensity = getExpenseIntensity(day.expenseAmountYen, maxExpenseAmountYen);
  const isFuture = isFutureCalendarDate(day.date, today);
  // 今日より後で記録が無い日だけ空欄・押せない・薄く表示する。記録がある未来の日は今日以前と同じ扱い。
  const isUnrecordedFuture = isFuture && day.expenseAmountYen === 0 && day.incomeAmountYen === 0;
  return {
    hasIncome: day.incomeAmountYen > 0,
    intensity,
    isSelected: selectedDate === day.date,
    isUnrecordedFuture,
  };
}

/** 日付cellの状態に応じたstyleを返す。 */
function getCalendarDayCellSx({
  intensity,
  isSelected,
  isUnrecordedFuture,
  theme,
}: {
  intensity: number;
  isSelected: boolean;
  isUnrecordedFuture: boolean;
  theme: Theme;
}) {
  return {
    alignItems: "stretch",
    backgroundColor: isUnrecordedFuture
      ? "var(--color-surface-sunken)"
      : getCellBackgroundColor(intensity, theme.palette.primary.main),
    border: isSelected ? `2px solid ${theme.palette.secondary.main}` : "1px solid",
    borderColor: isSelected ? "secondary.main" : "divider",
    borderRadius: 1,
    borderStyle: isUnrecordedFuture ? "dashed" : undefined,
    color: isUnrecordedFuture ? designTokens.color.text.secondary : getExpenseCellTextColor(),
    flexDirection: "column",
    justifyContent: "flex-start",
    minHeight: { xs: 68, sm: 78 },
    minWidth: 0,
    overflow: "hidden",
    p: { xs: 0.75, sm: 1 },
    textAlign: "left",
    transition: "border-color 120ms ease, box-shadow 120ms ease",
    width: "100%",
    "&:hover, &:focus-visible": {
      borderColor: "secondary.main",
      boxShadow: `0 0 0 2px ${alpha(theme.palette.secondary.main, 0.18)}`,
    },
  } as const;
}

/** 支出額の短い表示文字列を返す。 */
function getCalendarDayExpenseLabel(expenseAmountYen: number, isUnrecordedFuture: boolean) {
  if (isUnrecordedFuture) return null;
  if (expenseAmountYen > 0) return formatYenCompact(expenseAmountYen);
  return "支出なし";
}

/** 日付cell内の支出額を表示する。 */
function CalendarDayExpenseAmount({
  expenseAmountYen,
  isUnrecordedFuture,
}: {
  expenseAmountYen: number;
  isUnrecordedFuture: boolean;
}) {
  return (
    <Typography
      component="span"
      noWrap
      sx={{
        display: { xs: "none", sm: "block" },
        fontSize: { xs: "0.7rem", sm: "0.75rem" },
        fontVariantNumeric: "tabular-nums",
        mt: 0.5,
        opacity: expenseAmountYen > 0 ? 1 : 0.55,
        width: "100%",
      }}
    >
      {getCalendarDayExpenseLabel(expenseAmountYen, isUnrecordedFuture)}
    </Typography>
  );
}

/** 日付cell内の収入額とsuccess色markerを表示する。 */
function CalendarDayIncomeAmount({
  incomeAmountYen,
  intensity,
}: {
  incomeAmountYen: number;
  intensity: number;
}) {
  return (
    <Stack
      direction="row"
      spacing={0.35}
      sx={{ alignItems: "center", mt: "auto", minWidth: 0, width: "100%" }}
    >
      <Box
        aria-hidden
        sx={{
          backgroundColor: "success.main",
          borderRadius: "50%",
          flexShrink: 0,
          height: 6,
          width: 6,
        }}
      />
      <Typography
        component="span"
        noWrap
        sx={{
          color: intensity >= 4 ? "inherit" : "success.dark",
          display: { xs: "none", sm: "block" },
          fontSize: { xs: "0.7rem", sm: "0.75rem" },
          fontVariantNumeric: "tabular-nums",
          fontWeight: 700,
        }}
      >
        {formatYenCompact(incomeAmountYen)}
      </Typography>
    </Stack>
  );
}

/** 1日分の支出・収入セルを表示する。 */
export function MonthlySpendingCalendarDayCell({
  day,
  maxExpenseAmountYen,
  onDateSelect,
  selectedDate,
  theme,
  today,
}: {
  day: MonthlyCalendarDay;
  maxExpenseAmountYen: number;
  onDateSelect: (date: string) => void;
  selectedDate?: string | null;
  theme: Theme;
  today: string;
}) {
  const state = deriveCalendarDayCellState({
    day,
    maxExpenseAmountYen,
    selectedDate,
    today,
  });

  return (
    <ButtonBase
      aria-label={getDayLabel(day, state.isUnrecordedFuture)}
      aria-pressed={state.isSelected}
      data-date={day.date}
      data-expense-intensity={state.intensity}
      data-has-income={state.hasIncome}
      disabled={state.isUnrecordedFuture}
      onClick={() => onDateSelect(day.date)}
      sx={getCalendarDayCellSx({
        intensity: state.intensity,
        isSelected: state.isSelected,
        isUnrecordedFuture: state.isUnrecordedFuture,
        theme,
      })}
      type="button"
    >
      <Typography component="span" sx={{ fontWeight: 700, lineHeight: 1.1 }} variant="body2">
        {day.dayOfMonth}
      </Typography>
      <CalendarDayExpenseAmount
        expenseAmountYen={day.expenseAmountYen}
        isUnrecordedFuture={state.isUnrecordedFuture}
      />
      {state.hasIncome && (
        <CalendarDayIncomeAmount
          incomeAmountYen={day.incomeAmountYen}
          intensity={state.intensity}
        />
      )}
    </ButtonBase>
  );
}
