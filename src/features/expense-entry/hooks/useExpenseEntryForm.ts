import { useEffect } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { ExpenseEntryPrefill } from "../types/prefill";
import { useExpenseEntryMode, type ExpenseItemState } from "./useExpenseEntryMode";
import { useExpenseEntrySubmit } from "./useExpenseEntrySubmit";

export type { ExpenseItemState } from "./useExpenseEntryMode";

type UseExpenseEntryFormArgs = {
  weekStartDate: string;
  weekEndDate: string;
  todayDate: string;
  categories: Array<{ _id: Id<"categories">; name: string; color: string }>;
  initialEntryDate?: string;
  initialPrefill?: ExpenseEntryPrefill;
  onDateChange?: (date: string) => void;
  onEditStart?: () => void;
  onSaved?: (saved: { date: string }) => void;
  onUndoSuccess?: () => void;
};

export function useExpenseEntryForm({
  weekStartDate,
  todayDate,
  categories,
  initialEntryDate,
  initialPrefill,
  onDateChange,
  onEditStart,
  onSaved,
  onUndoSuccess,
}: UseExpenseEntryFormArgs) {
  const mode = useExpenseEntryMode({
    weekStartDate,
    todayDate,
    categories,
    initialEntryDate,
    initialPrefill,
  });

  useEffect(() => {
    onDateChange?.(mode.date);
  }, [mode.date, onDateChange]);

  const notifyEditStart = () => onEditStart?.();

  const submit = useExpenseEntrySubmit({
    date: mode.date,
    categories,
    shopName: mode.shopName,
    sourceAmount: mode.sourceAmount,
    isMultiMode: mode.isMultiMode,
    items: mode.items,
    memo: mode.memo,
    difference: mode.difference,
    singleAmountNum: mode.singleAmountNum,
    sourceAmountNum: mode.sourceAmountNum,
    setShopNameError: mode.setShopNameError,
    setSourceAmountError: mode.setSourceAmountError,
    setItemErrors: mode.setItemErrors,
    setMemoError: mode.setMemoError,
    resetAfterSave: mode.resetAfterSave,
    onSaved,
    onUndoSuccess,
  });

  return {
    shopName: mode.shopName,
    sourceAmount: mode.sourceAmount,
    date: mode.date,
    isMultiMode: mode.isMultiMode,
    items: mode.items,
    shopNameError: mode.shopNameError,
    sourceAmountError: mode.sourceAmountError,
    itemErrors: mode.itemErrors,
    memo: mode.memo,
    memoError: mode.memoError,
    difference: mode.difference,
    status: submit.status,
    saveCount: submit.saveCount,
    isUndoInProgress: submit.isUndoInProgress,
    apiError: submit.apiError,
    saveFeedback: submit.saveFeedback,
    showConfirmDialog: submit.showConfirmDialog,
    pendingDifference: submit.pendingDifference,
    setShopName: (value: string) => {
      notifyEditStart();
      mode.setShopName(value);
    },
    setSourceAmount: (value: string) => {
      notifyEditStart();
      mode.setSourceAmount(value);
    },
    setMemo: (value: string) => {
      notifyEditStart();
      mode.setMemo(value);
    },
    setDate: (date: string) => {
      notifyEditStart();
      mode.setDate(date);
    },
    applyEntryPrefill: (prefill: ExpenseEntryPrefill) => {
      notifyEditStart();
      mode.applyEntryPrefill(prefill);
    },
    handleEnterMultiMode: () => {
      notifyEditStart();
      mode.handleEnterMultiMode();
    },
    handleAddItem: () => {
      notifyEditStart();
      mode.handleAddItem();
    },
    handleRemoveItem: (index: number) => {
      notifyEditStart();
      mode.handleRemoveItem(index);
    },
    handleItemChange: (index: number, field: keyof ExpenseItemState, value: string) => {
      notifyEditStart();
      mode.handleItemChange(index, field, value);
    },
    showExitMultiConfirm: mode.showExitMultiConfirm,
    handleExitMultiMode: () => {
      notifyEditStart();
      mode.handleExitMultiMode();
    },
    handleConfirmExitMultiMode: () => {
      notifyEditStart();
      mode.handleConfirmExitMultiMode();
    },
    handleCancelExitMultiMode: mode.handleCancelExitMultiMode,
    handleSubmit: submit.handleSubmit,
    handleConfirmSave: submit.handleConfirmSave,
    handleCancelConfirm: submit.handleCancelConfirm,
    handleSaveFeedbackClose: submit.handleSaveFeedbackClose,
    handleUndoSavedExpense: submit.handleUndoSavedExpense,
  };
}
