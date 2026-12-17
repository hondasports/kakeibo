import { isValidIsoDateString } from "../../../../lib/domain/common/date";
import { generateWeekDays } from "./weekNavigation";

/** 帯の集計に使う支出1件。収入は呼び出し側で渡さない。 */
export type WeekBandExpense = {
  date: string;
  amountYen: number;
};

/** 週間天気の帯の1日分。 */
export type WeekBandDay = {
  isoDate: string;
  weekdayLabel: string;
  dateLabel: string;
  isToday: boolean;
  isFuture: boolean;
  expenseCount: number;
  expenseTotalYen: number;
};

/**
 * 週の開始日〜終了日の各日に、その日の支出の件数と合計を付ける。
 * 日付はJSTの YYYY-MM-DD 文字列どうしで比べる。
 */
export function buildWeekBandDays({
  weekStartDate,
  weekEndDate,
  today,
  expenses,
}: {
  weekStartDate: string;
  weekEndDate: string;
  today: string;
  expenses: readonly WeekBandExpense[];
}): WeekBandDay[] {
  if (!isValidIsoDateString(weekStartDate) || !isValidIsoDateString(weekEndDate)) {
    return [];
  }
  if (weekStartDate > weekEndDate) {
    return [];
  }

  const totals = new Map<string, { count: number; totalYen: number }>();
  for (const expense of expenses) {
    const current = totals.get(expense.date) ?? { count: 0, totalYen: 0 };
    totals.set(expense.date, {
      count: current.count + 1,
      totalYen: current.totalYen + expense.amountYen,
    });
  }

  const days: WeekBandDay[] = [];
  for (const day of generateWeekDays(weekStartDate, weekEndDate)) {
    const total = totals.get(day.isoDate);
    days.push({
      isoDate: day.isoDate,
      weekdayLabel: day.label,
      dateLabel: day.date,
      isToday: day.isoDate === today,
      isFuture: day.isoDate > today,
      expenseCount: total?.count ?? 0,
      expenseTotalYen: total?.totalYen ?? 0,
    });
  }
  return days;
}
