import { addDays, getMonthEndDate, isValidIsoDateString } from "../../../../lib/domain/common/date";
import { calculateWeekStartDate } from "../../../../lib/domain/week/weekDates";
import { buildWeekBandDays, type WeekBandDay } from "../../week";
import { normalizeMonth } from "../../../../lib/domain/common/month";

export type MonthlyCalendarDay = WeekBandDay & {
  hasIncome: boolean;
  isInMonth: boolean;
};

export type MonthlyCalendarWeek = {
  weekStartDate: string;
  weekEndDate: string;
  days: MonthlyCalendarDay[];
};

type MonthlySpendingCalendarData = {
  weeks: MonthlyCalendarWeek[];
};

type CalendarEntry = {
  date: string;
  amountYen: number;
};

export function isDateInMonth(date: string, month: string): boolean {
  const normalizedMonth = normalizeMonth(month);
  return (
    normalizedMonth !== null && date.startsWith(`${normalizedMonth}-`) && isValidIsoDateString(date)
  );
}

function toMonthBandDay(
  day: WeekBandDay,
  month: string,
  incomeTotalYen: number,
): MonthlyCalendarDay {
  const isInMonth = isDateInMonth(day.isoDate, month);
  return {
    ...day,
    hasIncome: isInMonth && incomeTotalYen > 0,
    isInMonth,
    expenseCount: isInMonth ? day.expenseCount : 0,
    expenseTotalYen: isInMonth ? day.expenseTotalYen : 0,
  };
}

function sanitizeCalendarEntries(entries: readonly CalendarEntry[]): CalendarEntry[] {
  return entries.map((entry) => ({
    ...entry,
    amountYen: Number.isFinite(entry.amountYen) ? Math.max(0, entry.amountYen) : 0,
  }));
}

function buildIncomeTotalsByDate(incomes: readonly CalendarEntry[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const income of sanitizeCalendarEntries(incomes)) {
    totals.set(income.date, (totals.get(income.date) ?? 0) + income.amountYen);
  }
  return totals;
}

/**
 * 月に重なる週を、ユーザー設定の週開始曜日に従う7日の行として作る。
 * 月外の日は列合わせのためだけに残し、件数・合計には数えない。
 */
export function buildMonthlySpendingCalendarData({
  month,
  expenses,
  incomes = [],
  today,
  weeklyStartDay,
}: {
  month: string;
  expenses: CalendarEntry[];
  incomes?: CalendarEntry[];
  today: string;
  weeklyStartDay?: number;
}): MonthlySpendingCalendarData {
  const normalizedMonth = normalizeMonth(month);
  if (normalizedMonth === null) {
    return { weeks: [] };
  }

  const monthStartDate = `${normalizedMonth}-01`;
  const monthEndDate = getMonthEndDate(monthStartDate);
  const firstWeekStartDate = calculateWeekStartDate(monthStartDate, weeklyStartDay);
  const bandExpenses = sanitizeCalendarEntries(expenses);
  const incomeTotalsByDate = buildIncomeTotalsByDate(incomes);
  const weeks: MonthlyCalendarWeek[] = [];

  for (
    let weekStartDate = firstWeekStartDate;
    weekStartDate <= monthEndDate;
    weekStartDate = addDays(weekStartDate, 7)
  ) {
    const weekEndDate = addDays(weekStartDate, 6);
    weeks.push({
      weekStartDate,
      weekEndDate,
      days: buildWeekBandDays({
        weekStartDate,
        weekEndDate,
        today,
        expenses: bandExpenses,
      }).map((day) =>
        toMonthBandDay(day, normalizedMonth, incomeTotalsByDate.get(day.isoDate) ?? 0),
      ),
    });
  }

  return { weeks };
}
