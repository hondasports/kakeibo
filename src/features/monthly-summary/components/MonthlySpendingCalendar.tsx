import { Box, Stack } from "@mui/material";
import { getTodayDateStringInJapan } from "../../../../lib/domain/common/date";
import { formatMonthLabel } from "../../../../lib/domain/common/month";
import { buildMonthlySpendingCalendarData } from "../utils/monthlySpendingCalendar";
import {
  MonthlySpendingCalendarHeader,
  MonthlySpendingCalendarSkeleton,
  MonthlySpendingCalendarWeekRow,
} from "./MonthlySpendingCalendarParts";

type CalendarEntry = {
  date: string;
  amountYen: number;
};

export function MonthlySpendingCalendar({
  expenses,
  incomes = [],
  isLoading = false,
  month,
  onDateSelect,
  selectedDate,
  weeklyStartDay,
}: {
  expenses: CalendarEntry[];
  incomes?: CalendarEntry[];
  isLoading?: boolean;
  month: string;
  onDateSelect: (date: string) => void;
  selectedDate?: string | null;
  weeklyStartDay?: number;
}) {
  const monthLabel = formatMonthLabel(month);
  const today = getTodayDateStringInJapan();
  const calendar = buildMonthlySpendingCalendarData({
    expenses,
    incomes,
    month,
    today,
    weeklyStartDay,
  });
  const isWeekLayoutReady = weeklyStartDay !== undefined;
  const isCalendarLoading = isLoading || !isWeekLayoutReady;

  return (
    <Box
      aria-label={`${monthLabel}の週ごとの支出`}
      className="monthly-spending-calendar"
      component="section"
      sx={{ minWidth: 0 }}
    >
      <Stack spacing={1.5}>
        <MonthlySpendingCalendarHeader monthLabel={monthLabel} />

        {isCalendarLoading ? (
          <MonthlySpendingCalendarSkeleton weeks={isWeekLayoutReady ? calendar.weeks : undefined} />
        ) : (
          <Stack spacing={0.75} sx={{ minWidth: 0 }}>
            {calendar.weeks.map((week) => (
              <MonthlySpendingCalendarWeekRow
                key={week.weekStartDate}
                onDateSelect={onDateSelect}
                selectedDate={selectedDate ?? undefined}
                week={week}
              />
            ))}
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
