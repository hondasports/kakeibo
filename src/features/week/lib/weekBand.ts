import { addDays, isValidIsoDateString } from "../../../../lib/domain/common/date";
import { WEEKDAY_LABELS } from "../../../utils/date";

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
  for (let isoDate = weekStartDate; isoDate <= weekEndDate; isoDate = addDays(isoDate, 1)) {
    const utcDate = new Date(`${isoDate}T00:00:00Z`);
    const total = totals.get(isoDate);
    days.push({
      isoDate,
      weekdayLabel: WEEKDAY_LABELS[utcDate.getUTCDay()],
      dateLabel: `${utcDate.getUTCMonth() + 1}/${utcDate.getUTCDate()}`,
      isToday: isoDate === today,
      isFuture: isoDate > today,
      expenseCount: total?.count ?? 0,
      expenseTotalYen: total?.totalYen ?? 0,
    });
  }
  return days;
}
