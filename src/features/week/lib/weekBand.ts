import { WEEKDAY_LABELS } from "../../../utils/date";

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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

function parseUtcCalendarDate(isoDate: string): Date | null {
  if (!ISO_DATE_PATTERN.test(isoDate)) return null;
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

/** 端末のタイムゾーンや夏時間切り替えに依存せず、開始日〜終了日の暦日を列挙する。 */
function enumerateUtcCalendarDays(
  weekStartDate: string,
  weekEndDate: string,
): Array<{ isoDate: string; weekdayLabel: string; dateLabel: string }> {
  const start = parseUtcCalendarDate(weekStartDate);
  const end = parseUtcCalendarDate(weekEndDate);
  if (!start || !end) return [];

  const days: Array<{ isoDate: string; weekdayLabel: string; dateLabel: string }> = [];
  const current = new Date(start.getTime());
  while (current.getTime() <= end.getTime()) {
    const year = current.getUTCFullYear();
    const month = current.getUTCMonth() + 1;
    const day = current.getUTCDate();
    days.push({
      isoDate: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      weekdayLabel: WEEKDAY_LABELS[current.getUTCDay()],
      dateLabel: `${month}/${day}`,
    });
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return days;
}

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
  const totals = new Map<string, { count: number; totalYen: number }>();
  for (const expense of expenses) {
    const current = totals.get(expense.date) ?? { count: 0, totalYen: 0 };
    totals.set(expense.date, {
      count: current.count + 1,
      totalYen: current.totalYen + expense.amountYen,
    });
  }

  return enumerateUtcCalendarDays(weekStartDate, weekEndDate).map((day) => {
    const total = totals.get(day.isoDate);
    return {
      isoDate: day.isoDate,
      weekdayLabel: day.weekdayLabel,
      dateLabel: day.dateLabel,
      isToday: day.isoDate === today,
      isFuture: day.isoDate > today,
      expenseCount: total?.count ?? 0,
      expenseTotalYen: total?.totalYen ?? 0,
    };
  });
}
