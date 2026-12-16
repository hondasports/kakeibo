import { Box, ButtonBase, Skeleton, Stack, Typography } from "@mui/material";
import { formatYen } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import { formatJapaneseDate } from "../../../utils/date";
import { focusVisibleInnerOutlineSx } from "../../ui";
import type { MonthlyCalendarDay, MonthlyCalendarWeek } from "../utils/monthlySpendingCalendar";

const visuallyHiddenSx = {
  position: "absolute",
  width: "1px",
  height: "1px",
  padding: 0,
  margin: "-1px",
  overflow: "hidden",
  clip: "rect(0, 0, 0, 0)",
  whiteSpace: "nowrap",
  border: 0,
} as const;

const todayFocusVisibleInnerOutline = {
  outline: "2px solid",
  outlineColor: designTokens.color.primary.contrastText,
  outlineOffset: "-2px",
} as const;

const todayFocusVisibleInnerOutlineSx = {
  "&:focus-visible": todayFocusVisibleInnerOutline,
  "&.Mui-focusVisible": todayFocusVisibleInnerOutline,
} as const;

export function MonthlySpendingCalendarHeader({ monthLabel }: { monthLabel: string }) {
  return (
    <Box>
      <Typography component="h2" gutterBottom variant="h6">
        週ごとの支出
      </Typography>
      <Typography color="text.secondary" variant="body2">
        {`${monthLabel}の日を選ぶと、その日の支出・収入一覧を表示します。件数と合計は支出だけを数えます。`}
      </Typography>
    </Box>
  );
}

function isUnrecordedFutureDay(day: MonthlyCalendarDay): boolean {
  return day.isInMonth && day.isFuture && day.expenseCount === 0 && !day.hasIncome;
}

function getDayAriaLabel(day: MonthlyCalendarDay): string {
  const dateLabel = formatJapaneseDate(day.isoDate);
  if (!day.isInMonth) {
    return `${dateLabel}（月外）`;
  }
  if (isUnrecordedFutureDay(day)) {
    return `${dateLabel}（これからの日）`;
  }
  if (day.expenseCount === 0) {
    return `${dateLabel}、${day.hasIncome ? "収入の記録あり" : "記録なし"}`;
  }
  return `${dateLabel}、支出${day.expenseCount}件、合計${formatYen(day.expenseTotalYen)}`;
}

function getDayStatusLabel(day: MonthlyCalendarDay, isUnrecordedFuture: boolean): string | null {
  if (!day.isInMonth) {
    return "月外";
  }
  if (day.isToday) {
    return "今日";
  }
  if (isUnrecordedFuture) {
    return "これから";
  }
  return null;
}

function MonthlyDayRecord({ day }: { day: MonthlyCalendarDay }) {
  if (!day.isInMonth) {
    return null;
  }

  if (day.expenseCount === 0) {
    return (
      <>
        <Box aria-hidden component="span" sx={{ display: "block" }}>
          —
        </Box>
        <Box component="span" sx={visuallyHiddenSx}>
          {day.hasIncome ? "収入の記録あり" : "記録なし"}
        </Box>
      </>
    );
  }

  return (
    <>
      <Box component="span" sx={{ display: "block", fontWeight: 700 }}>
        {day.expenseCount}件
      </Box>
      <Box component="span" sx={{ display: { xs: "none", md: "block" }, typography: "caption" }}>
        {formatYen(day.expenseTotalYen)}
      </Box>
    </>
  );
}

function MonthlyWeekBandDayCell({
  day,
  selectedDate,
  onDateSelect,
}: {
  day: MonthlyCalendarDay;
  selectedDate?: string;
  onDateSelect?: (date: string) => void;
}) {
  const isUnrecordedFuture = isUnrecordedFutureDay(day);
  const isTodayInMonth = day.isToday && day.isInMonth;
  const statusLabel = getDayStatusLabel(day, isUnrecordedFuture);
  const isSelected = day.isInMonth && selectedDate === day.isoDate;
  const canSelect = day.isInMonth && !isUnrecordedFuture && onDateSelect !== undefined;
  const textColor = isTodayInMonth
    ? "primary.contrastText"
    : !day.isInMonth || isUnrecordedFuture
      ? "text.secondary"
      : "text.primary";

  return (
    <Box component="li" sx={{ display: "flex", listStyle: "none", minWidth: 0 }}>
      <ButtonBase
        aria-current={isTodayInMonth ? "date" : undefined}
        aria-label={getDayAriaLabel(day)}
        aria-pressed={canSelect ? isSelected : undefined}
        className="monthly-week-band-day"
        data-date={day.isoDate}
        data-in-month={day.isInMonth ? "true" : "false"}
        disabled={!canSelect}
        disableRipple
        onClick={() => {
          if (canSelect) {
            onDateSelect(day.isoDate);
          }
        }}
        sx={{
          ...(isTodayInMonth ? todayFocusVisibleInnerOutlineSx : focusVisibleInnerOutlineSx),
          bgcolor: !day.isInMonth
            ? designTokens.color.surface.sunken
            : isTodayInMonth
              ? "primary.main"
              : "transparent",
          borderRadius: 0,
          boxShadow: isSelected
            ? `inset 0 0 0 2px ${
                isTodayInMonth
                  ? designTokens.color.primary.contrastText
                  : designTokens.color.secondary.main
              }`
            : "none",
          color: textColor,
          cursor: canSelect ? "pointer" : "default",
          display: "flex",
          flexDirection: "column",
          height: "100%",
          justifyContent: "flex-start",
          minHeight: designTokens.size.buttonMinHeightSp,
          minWidth: 0,
          px: { xs: 0.25, sm: 0.5 },
          py: { xs: 1, md: 1.5 },
          textAlign: "center",
          width: "100%",
          "&:hover": canSelect
            ? {
                bgcolor: isTodayInMonth ? "primary.main" : designTokens.color.surface.accent,
              }
            : undefined,
          "&.Mui-disabled": {
            color: textColor,
            opacity: 1,
          },
        }}
        type="button"
      >
        <Typography
          component="span"
          sx={{ display: "block", fontWeight: 700, typography: { xs: "body2", md: "body1" } }}
        >
          {day.weekdayLabel}
        </Typography>
        <Typography
          component="span"
          sx={{
            color: isTodayInMonth ? "inherit" : "text.secondary",
            display: "block",
            overflowWrap: "anywhere",
            typography: "caption",
          }}
        >
          {day.dateLabel}
        </Typography>
        <Box
          className="monthly-week-band-day-status"
          component="span"
          sx={{
            display: "block",
            fontWeight: 700,
            mb: 0.75,
            minHeight: { xs: "2.8em", sm: "1.4em" },
            overflowWrap: "anywhere",
            typography: "caption",
          }}
        >
          {statusLabel}
        </Box>
        <Box
          className="monthly-week-band-day-record"
          component="span"
          sx={{
            display: "block",
            fontVariantNumeric: "tabular-nums",
            minHeight: { xs: "1.25em", md: "2.5em" },
            typography: { xs: "caption", md: "body2" },
            width: "100%",
          }}
        >
          <MonthlyDayRecord day={day} />
        </Box>
      </ButtonBase>
    </Box>
  );
}

export function MonthlySpendingCalendarWeekRow({
  week,
  selectedDate,
  onDateSelect,
}: {
  week: MonthlyCalendarWeek;
  selectedDate?: string;
  onDateSelect?: (date: string) => void;
}) {
  const weekLabel = `${formatJapaneseDate(week.weekStartDate)}から${formatJapaneseDate(
    week.weekEndDate,
  )}の週`;

  return (
    <Box
      aria-label={weekLabel}
      component="ol"
      role="list"
      sx={{
        bgcolor: "background.paper",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        display: "grid",
        gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
        m: 0,
        overflow: "hidden",
        p: 0,
        "& > li + li": {
          borderLeft: "1px solid",
          borderColor: "divider",
        },
      }}
    >
      {week.days.map((day) => (
        <MonthlyWeekBandDayCell
          day={day}
          key={day.isoDate}
          onDateSelect={onDateSelect}
          selectedDate={selectedDate}
        />
      ))}
    </Box>
  );
}

export function MonthlySpendingCalendarSkeleton() {
  return (
    <Stack data-testid="monthly-spending-calendar-loading" spacing={0.75}>
      {Array.from({ length: 5 }, (_, index) => (
        <Skeleton height={72} key={index} sx={{ borderRadius: 1 }} variant="rounded" width="100%" />
      ))}
    </Stack>
  );
}
