import { useState } from "react";
import { isValidIsoDateString } from "../../../../lib/domain/common/date";
import { getWeekEndDate } from "../../week";
import type { ExpenseEntryPrefill } from "../types/prefill";

function isDateWithinWeek(weekStartDate: string, date: string): boolean {
  const weekEndDate = getWeekEndDate(weekStartDate);
  return weekStartDate <= date && date <= weekEndDate;
}

/**
 * 日付の初期値を返す。表示週に今日（JST）が含まれれば今日、含まれなければ週初日
 * （docs/ui-ux-design.md §6.1）。
 */
export function resolveEntryDefaultDate(weekStartDate: string, todayDate: string): string {
  return isDateWithinWeek(weekStartDate, todayDate) ? todayDate : weekStartDate;
}

/** 支出入力のヘッダー項目とエラー状態を管理する。 */
export function useExpenseEntryBaseFields({
  weekStartDate,
  todayDate,
  initialEntryDate,
  initialPrefill,
}: {
  weekStartDate: string;
  todayDate: string;
  initialEntryDate?: string;
  initialPrefill?: ExpenseEntryPrefill;
}) {
  const hasValidInitialEntryDate =
    initialEntryDate !== undefined &&
    isValidIsoDateString(initialEntryDate) &&
    isDateWithinWeek(weekStartDate, initialEntryDate);
  const [shopName, setShopNameState] = useState(initialPrefill?.title ?? "");
  const [sourceAmount, setSourceAmountState] = useState(
    initialPrefill ? String(initialPrefill.amountYen) : "",
  );
  const [date, setDateState] = useState(() =>
    hasValidInitialEntryDate && initialEntryDate
      ? initialEntryDate
      : resolveEntryDefaultDate(weekStartDate, todayDate),
  );
  const [hasManualDateSelection, setHasManualDateSelection] = useState(hasValidInitialEntryDate);
  const [shopNameError, setShopNameError] = useState("");
  const [sourceAmountError, setSourceAmountError] = useState("");
  // 支出全体のメモは明細（items）とは別のフォーム状態として持つ。
  // 明細行の増減で値が失われないようにするため（#1346）。
  const [memo, setMemoState] = useState(initialPrefill?.memo ?? "");
  const [memoError, setMemoError] = useState("");

  // BUG#1: weekStartDate が変わったら date をリセット（WeekNavigator 週移動時のstale防止）
  const [prevWeekStartDate, setPrevWeekStartDate] = useState(weekStartDate);
  const [prevTodayDate, setPrevTodayDate] = useState(todayDate);
  if (prevWeekStartDate !== weekStartDate) {
    setPrevWeekStartDate(weekStartDate);
    setPrevTodayDate(todayDate);
    setHasManualDateSelection(false);
    setDateState(resolveEntryDefaultDate(weekStartDate, todayDate));
  } else if (prevTodayDate !== todayDate) {
    setPrevTodayDate(todayDate);
    if (!hasManualDateSelection && isDateWithinWeek(weekStartDate, todayDate)) {
      setDateState(todayDate);
    }
  }

  return {
    shopName,
    sourceAmount,
    date,
    shopNameError,
    sourceAmountError,
    memo,
    memoError,
    setShopNameState,
    setSourceAmountState,
    setMemoState,
    setDate: (nextDate: string) => {
      setHasManualDateSelection(true);
      setDateState(nextDate);
    },
    setShopNameError,
    setSourceAmountError,
    setMemoError,
    setShopName: (v: string) => {
      setShopNameState(v);
      if (v.trim()) setShopNameError("");
    },
    setSourceAmount: (v: string) => {
      setSourceAmountState(v);
      if (v && parseInt(v, 10) > 0) setSourceAmountError("");
    },
    setMemo: (v: string) => {
      setMemoState(v);
      setMemoError("");
    },
  };
}
