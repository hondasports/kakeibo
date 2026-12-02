import { getCurrentMonth } from "../../../../lib/domain/common/month";
import { getCurrentWeekStartDate, normalizeWeekStartDate } from "../../week";
import { getRepresentativeSearchDate } from "../lib/expenseSearchPageModel";
import type { ExpenseSearchFormState } from "../lib/searchParams";

/** 履歴検索から週次・月次サマリーへ移動するpathを導出する。 */
export function useExpenseSearchNavigation(
  applied: ExpenseSearchFormState,
  weeklyStartDay: number | undefined,
) {
  // 期間が複数月にまたがるときは開始日側の月・週を代表として使う。
  const representativeDate = getRepresentativeSearchDate(applied);
  const linkedWeekStart =
    representativeDate !== undefined
      ? normalizeWeekStartDate(representativeDate, weeklyStartDay)
      : null;
  const monthlyPath =
    representativeDate !== undefined
      ? `/months/${representativeDate.slice(0, 7)}`
      : `/months/${getCurrentMonth()}`;
  const weeklyPath =
    linkedWeekStart !== null && linkedWeekStart !== undefined
      ? `/weeks/${linkedWeekStart}`
      : `/weeks/${getCurrentWeekStartDate(weeklyStartDay)}`;
  const weekSummaryPath = (date: string) =>
    `/weeks/${normalizeWeekStartDate(date, weeklyStartDay ?? 1) ?? date}`;

  return { monthlyPath, weeklyPath, weekSummaryPath };
}
