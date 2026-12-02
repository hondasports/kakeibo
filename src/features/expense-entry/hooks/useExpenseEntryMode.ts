import { useState } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { ExpenseEntryPrefill } from "../types/prefill";
import {
  createEmptyExpenseItem,
  resolveEntryCategoryId,
  type EntryCategory,
} from "./expenseEntryModeModel";
import { resolveEntryDefaultDate, useExpenseEntryBaseFields } from "./useExpenseEntryBaseFields";
import { useExpenseEntryItemsState, type ExpenseItemState } from "./useExpenseEntryItemsState";
import { useExpenseEntryMultiMode } from "./useExpenseEntryMultiMode";

export { resolveEntryDefaultDate };
export type { ExpenseItemState };

type UseExpenseEntryModeArgs = {
  weekStartDate: string;
  categories: EntryCategory[];
  initialPrefill?: ExpenseEntryPrefill;
};

/** 支出入力のヘッダー・明細行・複数明細モードを束ねる。 */
export function useExpenseEntryMode({
  weekStartDate,
  categories,
  initialPrefill,
}: UseExpenseEntryModeArgs) {
  const base = useExpenseEntryBaseFields({ weekStartDate, initialPrefill });
  const itemState = useExpenseEntryItemsState({ categories, initialPrefill });
  const { items, itemErrors, setItems, setItemErrors } = itemState;
  const [isMultiModeState, setIsMultiModeState] = useState(false);

  // 単一モードの差額計算 (入力した合計金額 vs items[0].amountYen)
  const singleAmountNum = parseInt(items[0]?.amountYen || "0", 10) || 0;
  const sourceAmountNum = parseInt(base.sourceAmount || "0", 10) || 0;

  // 複数モードの差額
  const totalItemAmount = items.reduce((sum, item) => {
    const n = parseInt(item.amountYen || "0", 10) || 0;
    return sum + n;
  }, 0);
  const difference =
    isMultiModeState && sourceAmountNum > 0 ? sourceAmountNum - totalItemAmount : null;

  // 履歴の複写・お気に入りを単一モードのフォームへ適用する
  const applyEntryPrefill = (prefill: ExpenseEntryPrefill) => {
    base.setShopNameState(prefill.title);
    base.setShopNameError("");
    base.setSourceAmountState(String(prefill.amountYen));
    base.setSourceAmountError("");
    base.setMemoState(prefill.memo ?? "");
    base.setMemoError("");
    setItems([
      {
        categoryId: resolveEntryCategoryId(prefill.categoryId as Id<"categories">, categories),
        amountYen: "",
        title: "",
        memo: "",
      },
    ]);
    setItemErrors([{}]);
    setIsMultiModeState(false);
  };

  const resetAfterSave = () => {
    // §6.6: 保存後はカテゴリを引き継ぐ。一覧に無い場合は先頭へフォールバック
    const carriedCategoryId = resolveEntryCategoryId(items[0]?.categoryId, categories);
    base.setShopNameState("");
    base.setSourceAmountState("");
    base.setMemoState("");
    base.setMemoError("");
    setItems([createEmptyExpenseItem(carriedCategoryId)]);
    setItemErrors([{}]);
    setIsMultiModeState(false);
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
    shopName: base.shopName,
    sourceAmount: base.sourceAmount,
    setShopNameError: base.setShopNameError,
    setSourceAmountError: base.setSourceAmountError,
    setIsMultiMode: setIsMultiModeState,
    setItems,
    setItemErrors,
    setSourceAmount: base.setSourceAmountState,
  });

  return {
    shopName: base.shopName,
    sourceAmount: base.sourceAmount,
    date: base.date,
    isMultiMode: isMultiModeState,
    items,
    shopNameError: base.shopNameError,
    sourceAmountError: base.sourceAmountError,
    itemErrors,
    memo: base.memo,
    memoError: base.memoError,
    difference,
    singleAmountNum,
    sourceAmountNum,
    setShopName: base.setShopName,
    setSourceAmount: base.setSourceAmount,
    setMemo: base.setMemo,
    setMemoError: base.setMemoError,
    setDate: base.setDate,
    setShopNameError: base.setShopNameError,
    setSourceAmountError: base.setSourceAmountError,
    setItemErrors,
    applyEntryPrefill,
    handleEnterMultiMode,
    handleAddItem: itemState.handleAddItem,
    handleRemoveItem: itemState.handleRemoveItem,
    handleItemChange: itemState.handleItemChange,
    showExitMultiConfirm,
    handleExitMultiMode,
    handleConfirmExitMultiMode,
    handleCancelExitMultiMode,
    resetAfterSave,
  };
}
