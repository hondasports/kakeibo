import dayjs, { type Dayjs } from "dayjs";
import {
  getHistoryDatePresetForRange,
  type HistoryDatePreset,
} from "../../../../lib/domain/expenseSearch/datePresets";
import type { ExpenseSearchFormState } from "../lib/searchParams";

export const pickerPaperSx = {
  "& .MuiPaper-root": {
    border: "1px solid",
    borderColor: "divider",
  },
} as const;

export const KEYWORD_FIELD_HELP =
  '店名・品名・銀行名・メモを部分一致で探します。空白区切りでAND、先頭「-」で除外、「"..."」でそのまま検索';

export const datePresetOptions: Array<{
  label: string;
  value: Exclude<HistoryDatePreset, "custom">;
}> = [
  { label: "今週", value: "thisWeek" },
  { label: "今月", value: "thisMonth" },
  { label: "先月", value: "lastMonth" },
  { label: "直近3か月", value: "last3Months" },
  { label: "今年", value: "thisYear" },
];

export function dateFromIso(value: string): Dayjs | null {
  if (!value) return null;
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed : null;
}

export function isoFromDate(value: Dayjs | null): string {
  return value?.isValid() ? value.format("YYYY-MM-DD") : "";
}

/** 検索条件のうちクリア対象になる値が入っているか判定する。 */
export function hasExpenseSearchFilter(state: ExpenseSearchFormState) {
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

/** 現在の日付範囲に一致する期間プリセットを導出する。 */
export function resolveExpenseSearchDatePreset(
  state: ExpenseSearchFormState,
  weekStartDay?: number,
) {
  return state.startDate && state.endDate
    ? getHistoryDatePresetForRange(
        { startDate: state.startDate, endDate: state.endDate },
        undefined,
        weekStartDay,
      )
    : "custom";
}
