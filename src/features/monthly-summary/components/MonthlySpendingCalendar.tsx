import { Box, Paper, Skeleton, Stack, Typography, useTheme } from "@mui/material";
import { getTodayDateStringInJapan } from "../../../../lib/domain/common/date";
import { formatMonthLabel } from "../lib/monthNavigation";
import { buildMonthlySpendingCalendarData } from "../utils/monthlySpendingCalendar";
import {
  MonthlyCalendarWeekdayRow,
  MonthlySpendingCalendarDayCell,
  MonthlySpendingCalendarHeader,
} from "./MonthlySpendingCalendarParts";

type CalendarEntry = {
  date: string;
  amountYen: number;
};

export function MonthlySpendingCalendar({
  expenses,
  incomes,
  isLoading = false,
  month,
  onDateSelect,
  selectedDate,
}: {
  expenses: CalendarEntry[];
  incomes: CalendarEntry[];
  isLoading?: boolean;
  month: string;
  onDateSelect: (date: string) => void;
  selectedDate?: string | null;
}) {
  const theme = useTheme();
  const calendar = buildMonthlySpendingCalendarData({ expenses, incomes, month });
  const monthLabel = formatMonthLabel(month);
  const today = getTodayDateStringInJapan();

  return (
    <Paper className="paper-panel monthly-spending-calendar" elevation={0}>
      <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Stack spacing={1.5}>
          <MonthlySpendingCalendarHeader monthLabel={monthLabel} />

          {isLoading ? (
            <Skeleton
              data-testid="monthly-spending-calendar-loading"
              height={280}
              variant="rounded"
            />
          ) : (
            <Box
              aria-label={`${monthLabel}の支出カレンダー`}
              role="grid"
              sx={{ display: "grid", gap: 0.75, minWidth: 0 }}
            >
              <MonthlyCalendarWeekdayRow />

              <Box
                sx={{
                  display: "grid",
                  gap: 0.75,
                  gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
                }}
              >
                {calendar.cells.map((day, index) =>
                  day === null ? (
                    <Box
                      aria-hidden
                      key={`empty-${index}`}
                      sx={{ minHeight: { xs: 68, sm: 78 } }}
                    />
                  ) : (
                    <MonthlySpendingCalendarDayCell
                      day={day}
                      key={day.date}
                      maxExpenseAmountYen={calendar.maxExpenseAmountYen}
                      onDateSelect={onDateSelect}
                      selectedDate={selectedDate}
                      theme={theme}
                      today={today}
                    />
                  ),
                )}
              </Box>
            </Box>
          )}

          <Typography color="text.secondary" variant="caption">
            日付をタップすると、その日の支出・収入一覧を表示します。収入は緑の印で区別しています。
          </Typography>
        </Stack>
      </Box>
    </Paper>
  );
}
