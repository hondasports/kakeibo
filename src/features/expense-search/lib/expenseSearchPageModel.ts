import { formatDateForDisplay } from "../../../utils/date";
import type { ExpenseSearchFormState } from "./searchParams";

/** 検索期間を人が読める短い表示へ変換する。 */
export function formatSearchPeriodLabel(state: ExpenseSearchFormState): string {
  const start = state.startDate ? formatDateForDisplay(state.startDate) : null;
  const end = state.endDate ? formatDateForDisplay(state.endDate) : null;
  if (start !== null && end !== null) {
    return `${start}〜${end}`;
  }
  if (start !== null) {
    return `${start}以降`;
  }
  if (end !== null) {
    return `${end}まで`;
  }
  return "全期間";
}

/** 絞り込み条件が1件でも指定されているか判定する。 */
export function hasAnyFilter(state: ExpenseSearchFormState): boolean {
  return (
    state.entryType !== "all" ||
    [
      state.shopQuery,
      state.categoryId,
      state.minAmountYen,
      state.maxAmountYen,
      state.startDate,
      state.endDate,
    ].some((value) => value.length > 0)
  );
}

/** 月次・週次リンクの基準にする代表日を返す。 */
export function getRepresentativeSearchDate(state: ExpenseSearchFormState): string | undefined {
  return state.startDate.length > 0
    ? state.startDate
    : state.endDate.length > 0
      ? state.endDate
      : undefined;
}
