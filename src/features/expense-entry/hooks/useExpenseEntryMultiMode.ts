import { useState } from "react";
import type { ExpenseItemEntryErrors } from "../validation/expenseItems";
import type { ExpenseItemState } from "./useExpenseEntryMode";
import {
  createEmptyExpenseItem,
  resolveEntryCategoryId,
  type EntryCategory,
} from "./expenseEntryModeModel";

function hasItemInput(item: ExpenseItemState) {
  return item.amountYen.trim() !== "" || item.title.trim() !== "" || item.memo.trim() !== "";
}

/** 複数明細モードへの出入りと明細破棄確認を管理する。 */
export function useExpenseEntryMultiMode({
  categories,
  items,
  shopName,
  sourceAmount,
  setShopNameError,
  setSourceAmountError,
  setIsMultiMode,
  setItems,
  setItemErrors,
  setSourceAmount,
}: {
  categories: EntryCategory[];
  items: ExpenseItemState[];
  shopName: string;
  sourceAmount: string;
  setShopNameError: (value: string) => void;
  setSourceAmountError: (value: string) => void;
  setIsMultiMode: (value: boolean) => void;
  setItems: (value: ExpenseItemState[]) => void;
  setItemErrors: (value: ExpenseItemEntryErrors[]) => void;
  setSourceAmount: (value: string) => void;
}) {
  const [showExitMultiConfirm, setShowExitMultiConfirm] = useState(false);

  const handleEnterMultiMode = () => {
    if (!shopName.trim()) {
      setShopNameError("店舗名 / 支払先を入れると保存できます");
      return;
    }
    if (!sourceAmount || parseInt(sourceAmount, 10) <= 0) {
      setSourceAmountError("金額を入れると保存できます");
      return;
    }
    setIsMultiMode(true);
    // 既存の入力内容を最初の項目として引き継ぐ（カテゴリは単一モードの選択を維持。
    // メモは支出全体のフォーム状態に保持されるため明細には入れない）
    setItems([
      {
        ...createEmptyExpenseItem(resolveEntryCategoryId(items[0]?.categoryId, categories)),
        title: shopName,
      },
    ]);
    setItemErrors([{}]);
  };

  // 複数項目モード → 単一モードへ戻る。店名・日付・メモは引き継ぎ、
  // 金額は明細合計を入れる（明細が未入力なら既存の合計金額を保持）
  const exitMultiMode = () => {
    const totalAmount = items.reduce(
      (sum, item) => sum + (parseInt(item.amountYen || "0", 10) || 0),
      0,
    );
    const firstItem = items[0];
    setSourceAmount(totalAmount > 0 ? String(totalAmount) : sourceAmount);
    setItems([createEmptyExpenseItem(resolveEntryCategoryId(firstItem?.categoryId, categories))]);
    setItemErrors([{}]);
    setIsMultiMode(false);
  };

  const handleExitMultiMode = () => {
    // 入力済みの明細が2件以上あるときだけ、内訳が破棄されることを確認する
    if (items.filter(hasItemInput).length >= 2) {
      setShowExitMultiConfirm(true);
      return;
    }
    exitMultiMode();
  };

  const handleConfirmExitMultiMode = () => {
    setShowExitMultiConfirm(false);
    exitMultiMode();
  };

  const handleCancelExitMultiMode = () => {
    setShowExitMultiConfirm(false);
  };

  return {
    handleCancelExitMultiMode,
    handleConfirmExitMultiMode,
    handleEnterMultiMode,
    handleExitMultiMode,
    showExitMultiConfirm,
  };
}
