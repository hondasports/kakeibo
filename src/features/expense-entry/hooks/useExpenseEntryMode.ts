import { useState } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { getTodayDateStringInJapan } from "../../../../lib/domain/common/date";
import { getWeekEndDate } from "../../week";
import type { ExpenseItemEntryErrors } from "../validation/expenseItems";
import type { ExpenseEntryPrefill } from "../types/prefill";
import {
  createEmptyExpenseItem,
  resolveEntryCategoryId,
  type EntryCategory,
} from "./expenseEntryModeModel";
import { useExpenseEntryMultiMode } from "./useExpenseEntryMultiMode";

export type ExpenseItemState = {
  categoryId: Id<"categories"> | "";
  amountYen: string;
  title: string;
  memo: string;
};

type UseExpenseEntryModeArgs = {
  weekStartDate: string;
  categories: EntryCategory[];
  initialPrefill?: ExpenseEntryPrefill;
};

/**
 * 日付の初期値を返す。表示週に今日（JST）が含まれれば今日、含まれなければ週初日
 * （docs/ui-ux-design.md §6.1）。
 */
export function resolveEntryDefaultDate(weekStartDate: string, todayDate?: string): string {
  const today = todayDate ?? getTodayDateStringInJapan();
  const weekEndDate = getWeekEndDate(weekStartDate);
  return weekStartDate <= today && today <= weekEndDate ? today : weekStartDate;
}

export function useExpenseEntryMode({
  weekStartDate,
  categories,
  initialPrefill,
}: UseExpenseEntryModeArgs) {
  const [shopName, setShopNameState] = useState(initialPrefill?.title ?? "");
  const [sourceAmount, setSourceAmountState] = useState(
    initialPrefill ? String(initialPrefill.amountYen) : "",
  );
  const [date, setDate] = useState(() => resolveEntryDefaultDate(weekStartDate));
  const [isMultiMode, setIsMultiMode] = useState(false);
  const [items, setItems] = useState<ExpenseItemState[]>([
    createEmptyExpenseItem(
      resolveEntryCategoryId(
        initialPrefill?.categoryId as Id<"categories"> | "" | undefined,
        categories,
      ),
    ),
  ]);

  const [shopNameError, setShopNameError] = useState("");
  const [sourceAmountError, setSourceAmountError] = useState("");
  const [itemErrors, setItemErrors] = useState<ExpenseItemEntryErrors[]>([{}]);
  // 支出全体のメモは明細（items）とは別のフォーム状態として持つ。
  // 明細行の増減で値が失われないようにするため（#1346）。
  const [memo, setMemoState] = useState(initialPrefill?.memo ?? "");
  const [memoError, setMemoError] = useState("");

  // BUG#1: weekStartDate が変わったら date をリセット（WeekNavigator 週移動時のstale防止）
  const [prevWeekStartDate, setPrevWeekStartDate] = useState(weekStartDate);
  if (prevWeekStartDate !== weekStartDate) {
    setPrevWeekStartDate(weekStartDate);
    setDate(resolveEntryDefaultDate(weekStartDate));
  }

  // ANALYSIS#1: categories が非同期ロードされたとき items[0].categoryId を更新
  const [prevCategories, setPrevCategories] = useState(categories);
  if (prevCategories !== categories) {
    setPrevCategories(categories);
    const firstCategoryId = categories[0]?._id ?? "";
    if (firstCategoryId) {
      setItems((prev) =>
        prev.map((item, i) =>
          i === 0 && !categories.some((category) => category._id === item.categoryId)
            ? { ...item, categoryId: firstCategoryId }
            : item,
        ),
      );
    }
  }

  // 単一モードの差額計算 (入力した合計金額 vs items[0].amountYen)
  const singleAmountNum = parseInt(items[0]?.amountYen || "0", 10) || 0;
  const sourceAmountNum = parseInt(sourceAmount || "0", 10) || 0;

  // 複数モードの差額
  const totalItemAmount = items.reduce((sum, item) => {
    const n = parseInt(item.amountYen || "0", 10) || 0;
    return sum + n;
  }, 0);
  const difference = isMultiMode && sourceAmountNum > 0 ? sourceAmountNum - totalItemAmount : null;

  // 履歴の複写・お気に入りを単一モードのフォームへ適用する
  const applyEntryPrefill = (prefill: ExpenseEntryPrefill) => {
    setShopNameState(prefill.title);
    setShopNameError("");
    setSourceAmountState(String(prefill.amountYen));
    setSourceAmountError("");
    setMemoState(prefill.memo ?? "");
    setMemoError("");
    setItems([
      {
        categoryId: resolveEntryCategoryId(prefill.categoryId as Id<"categories">, categories),
        amountYen: "",
        title: "",
        memo: "",
      },
    ]);
    setItemErrors([{}]);
    setIsMultiMode(false);
  };

  const handleAddItem = () => {
    setItems((prev) => [...prev, createEmptyExpenseItem(categories[0]?._id ?? "")]);
    setItemErrors((prev) => [...prev, {}]);
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
    setItemErrors((prev) => prev.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: keyof ExpenseItemState, value: string) => {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
    setItemErrors((prev) =>
      prev.map((err, i) => (i === index ? { ...err, [field]: undefined } : err)),
    );
  };

  const resetAfterSave = () => {
    // §6.6: 保存後はカテゴリを引き継ぐ。一覧に無い場合は先頭へフォールバック
    const carriedCategoryId = resolveEntryCategoryId(items[0]?.categoryId, categories);
    setShopNameState("");
    setSourceAmountState("");
    setMemoState("");
    setMemoError("");
    setItems([createEmptyExpenseItem(carriedCategoryId)]);
    setItemErrors([{}]);
    setIsMultiMode(false);
  };

  const {
    handleCancelExitMultiMode,
    handleConfirmExitMultiMode,
    handleEnterMultiMode,
    handleExitMultiMode,
    showExitMultiConfirm,
  } = useExpenseEntryMultiMode({
    categories,
    items,
    shopName,
    sourceAmount,
    setShopNameError,
    setSourceAmountError,
    setIsMultiMode,
    setItems,
    setItemErrors,
    setSourceAmount: setSourceAmountState,
  });

  return {
    shopName,
    sourceAmount,
    date,
    isMultiMode,
    items,
    shopNameError,
    sourceAmountError,
    itemErrors,
    memo,
    memoError,
    difference,
    singleAmountNum,
    sourceAmountNum,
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
    setMemoError,
    setDate,
    setShopNameError,
    setSourceAmountError,
    setItemErrors,
    applyEntryPrefill,
    handleEnterMultiMode,
    handleAddItem,
    handleRemoveItem,
    handleItemChange,
    showExitMultiConfirm,
    handleExitMultiMode,
    handleConfirmExitMultiMode,
    handleCancelExitMultiMode,
    resetAfterSave,
  };
}
