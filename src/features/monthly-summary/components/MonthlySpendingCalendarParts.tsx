import { Box, ButtonBase, Stack, Typography } from "@mui/material";
import { formatYen } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import { formatJapaneseDate } from "../../../utils/date";
import {
  focusVisibleInnerOutline,
  focusVisibleInnerOutlineSx,
  QuietLoadingLines,
  recordPrimaryLineMinHeight,
  recordSecondaryLineMinHeight,
  visuallyHiddenSx,
} from "../../ui";
import type { MonthlyCalendarDay, MonthlyCalendarWeek } from "../utils/monthlySpendingCalendar";

const todayFocusVisibleInnerOutline = {
  ...focusVisibleInnerOutline,
  outlineColor: designTokens.color.primary.contrastText,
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
      <Typography sx={{ color: "text.secondary" }} variant="body2">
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
        <Box
          aria-hidden
          component="span"
          sx={{ display: "block", minHeight: recordPrimaryLineMinHeight }}
        >
          —
        </Box>
        <Box
          aria-hidden
          component="span"
          sx={{
            display: { xs: "none", md: "block" },
            minHeight: recordSecondaryLineMinHeight,
            typography: "caption",
          }}
        />
        <Box component="span" sx={visuallyHiddenSx}>
          {day.hasIncome ? "収入の記録あり" : "記録なし"}
        </Box>
      </>
    );
  }

  return (
    <>
      <Box
        component="span"
        sx={{ display: "block", fontWeight: 700, minHeight: recordPrimaryLineMinHeight }}
      >
        {day.expenseCount}件
      </Box>
      <Box
        component="span"
        sx={{
          display: { xs: "none", md: "block" },
          minHeight: recordSecondaryLineMinHeight,
          typography: "caption",
        }}
      >
        {formatYen(day.expenseTotalYen)}
      </Box>
    </>
  );
}

function MonthlyWeekBandDayCell({
  day,
  isLoading = false,
  selectedDate,
  onDateSelect,
}: {
  day: MonthlyCalendarDay;
  isLoading?: boolean;
  selectedDate?: string;
  onDateSelect?: (date: string) => void;
}) {
  const isUnrecordedFuture = isUnrecordedFutureDay(day);
  const isTodayInMonth = day.isToday && day.isInMonth;
  const statusLabel = getDayStatusLabel(day, isUnrecordedFuture);
  const isSelected = day.isInMonth && selectedDate === day.isoDate;
  const canSelect =
    !isLoading && day.isInMonth && !isUnrecordedFuture && onDateSelect !== undefined;
  const textColor = isTodayInMonth
    ? "primary.contrastText"
    : !day.isInMonth || isUnrecordedFuture
      ? "text.secondary"
      : "text.primary";

  return (
    <Box component="li" sx={{ display: "flex", listStyle: "none", minWidth: 0 }}>
      <ButtonBase
        aria-current={isTodayInMonth ? "date" : undefined}
        aria-label={
          isLoading ? `${formatJapaneseDate(day.isoDate)}、読み込み中` : getDayAriaLabel(day)
        }
        aria-pressed={canSelect ? isSelected : undefined}
        className="monthly-week-band-day"
        data-date={day.isoDate}
        data-in-month={day.isInMonth ? "true" : "false"}
        disabled={!canSelect}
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
          {isLoading ? <QuietLoadingLines showTotalLine /> : <MonthlyDayRecord day={day} />}
        </Box>
      </ButtonBase>
    </Box>
  );
}

export function MonthlySpendingCalendarWeekRow({
  week,
  isLoading = false,
  selectedDate,
  onDateSelect,
}: {
  week: MonthlyCalendarWeek;
  isLoading?: boolean;
  selectedDate?: string;
  onDateSelect?: (date: string) => void;
}) {
  const weekLabel = `${formatJapaneseDate(week.weekStartDate)}から${formatJapaneseDate(
    week.weekEndDate,
  )}の週`;

  return (
    <Box
      aria-busy={isLoading ? "true" : undefined}
      aria-label={isLoading ? `${weekLabel}を読み込み中` : weekLabel}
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
          isLoading={isLoading}
          key={day.isoDate}
          onDateSelect={onDateSelect}
          selectedDate={selectedDate}
        />
      ))}
    </Box>
  );
}

export function MonthlySpendingCalendarSkeleton({ weeks }: { weeks?: MonthlyCalendarWeek[] }) {
  if (!weeks) {
    return (
      <Stack
        aria-busy="true"
        aria-label="週ごとの支出を読み込み中"
        data-testid="monthly-spending-calendar-loading"
        role="status"
        spacing={0.75}
      >
        {Array.from({ length: 5 }, (_, index) => (
          <Box
            data-monthly-loading-blank-row
            key={index}
            sx={{ height: 72, position: "relative", width: "100%" }}
          >
            {index === 0 ? (
              <Box component="span" sx={visuallyHiddenSx}>
                週ごとの支出を読み込み中
              </Box>
            ) : null}
          </Box>
        ))}
      </Stack>
    );
  }

  return (
    <Stack data-testid="monthly-spending-calendar-loading" spacing={0.75}>
      {weeks.map((week) => (
        <MonthlySpendingCalendarWeekRow isLoading key={week.weekStartDate} week={week} />
      ))}
    </Stack>
  );
}
