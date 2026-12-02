import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  validateExpenseItems,
  validateExpenseMemoEntry,
  type ExpenseItemEntryErrors,
  type ExpenseItemEntryInput,
} from "../validation/expenseItems";
import type { ExpenseItemState } from "./useExpenseEntryMode";

type ItemValidationResult = ReturnType<typeof validateExpenseItems>;

/** 保存用の明細入力を現在の入力モードから組み立てる。 */
function buildExpenseItemInputs({
  isMultiMode,
  items,
  memo,
  singleAmountNum,
  sourceAmount,
  shopName,
}: {
  isMultiMode: boolean;
  items: ExpenseItemState[];
  memo: string;
  singleAmountNum: number;
  sourceAmount: string;
  shopName: string;
}): ExpenseItemEntryInput[] {
  return isMultiMode
    ? items.map((item, index) => ({
        categoryId: item.categoryId,
        amountYen: item.amountYen,
        title: item.title,
        memo: (index === 0 ? memo : item.memo) || undefined,
      }))
    : [
        {
          categoryId: items[0]?.categoryId ?? "",
          amountYen: singleAmountNum > 0 ? String(singleAmountNum) : sourceAmount,
          title: shopName,
          memo: memo || undefined,
        },
      ];
}

/** 単一入力モードの必須項目を検証してエラー表示へ反映する。 */
function validateSingleModeEntry({
  shopName,
  sourceAmount,
  setShopNameError,
  setSourceAmountError,
}: {
  shopName: string;
  sourceAmount: string;
  setShopNameError: (error: string) => void;
  setSourceAmountError: (error: string) => void;
}) {
  let hasError = false;
  if (!shopName.trim()) {
    setShopNameError("店舗名 / 支払先は必須です");
    hasError = true;
  }
  if (!sourceAmount || parseInt(sourceAmount, 10) <= 0) {
    setSourceAmountError("金額は必須です");
    hasError = true;
  }
  return !hasError;
}

/** 明細validation失敗を入力エラーまたは全体エラーへ反映する。 */
function applyItemValidationFailure({
  validation,
  setItemErrors,
  setApiError,
  setStatus,
}: {
  validation: Extract<ItemValidationResult, { success: false }>;
  setItemErrors: (errors: ExpenseItemEntryErrors[]) => void;
  setApiError: (error: string) => void;
  setStatus: (status: "idle" | "submitting" | "success" | "error") => void;
}) {
  if (validation.reason === "item_errors") {
    setItemErrors(validation.itemErrors);
    setStatus("idle");
    return;
  }
  if (validation.reason === "no_items") {
    setApiError("支出項目を1件以上入力してください");
    setStatus("error");
    return;
  }
  // amount_exceeded: 保存禁止（UIで既にブロック済み）
  setStatus("idle");
}

/** メモと明細を検証し、保存可能な明細入力だけを返す。 */
function prepareExpenseSubmission({
  isMultiMode,
  items,
  memo,
  singleAmountNum,
  sourceAmount,
  sourceAmountNum,
  shopName,
  setMemoError,
  setItemErrors,
  setApiError,
  setStatus,
}: {
  isMultiMode: boolean;
  items: ExpenseItemState[];
  memo: string;
  singleAmountNum: number;
  sourceAmount: string;
  sourceAmountNum: number;
  shopName: string;
  setMemoError: (error: string) => void;
  setItemErrors: (errors: ExpenseItemEntryErrors[]) => void;
  setApiError: (error: string) => void;
  setStatus: (status: "idle" | "submitting" | "success" | "error") => void;
}) {
  // 支出全体のメモは明細とは別のフォーム状態。保存データの形（明細ごとの memo）に
  // 合わせて先頭明細へ割り当てる。検証失敗時はメモ欄にエラーを出す
  const memoValidation = validateExpenseMemoEntry(memo);
  if (!memoValidation.success) {
    setMemoError(memoValidation.error);
    setStatus("idle");
    return null;
  }

  const itemInputs = buildExpenseItemInputs({
    isMultiMode,
    items,
    memo,
    singleAmountNum,
    sourceAmount,
    shopName,
  });
  const validation = validateExpenseItems({
    sourceAmount: isMultiMode && sourceAmountNum > 0 ? sourceAmountNum : undefined,
    items: itemInputs,
  });
  if (!validation.success) {
    applyItemValidationFailure({ validation, setItemErrors, setApiError, setStatus });
    return null;
  }
  return validation;
}

/** Convex mutationへ渡す支出entry作成引数を組み立てる。 */
function buildCreateExpenseEntriesArgs({
  date,
  shopName,
  sourceAmountNum,
  validation,
}: {
  date: string;
  shopName: string;
  sourceAmountNum: number;
  validation: Extract<ItemValidationResult, { success: true }>;
}) {
  return {
    date,
    shopName: shopName.trim(),
    sourceAmountYen: sourceAmountNum > 0 ? sourceAmountNum : undefined,
    items: validation.data.items.map((item) => ({
      categoryId: item.categoryId,
      amountYen: item.amountYen,
      title: item.title,
      memo: item.memo,
    })),
  };
}

type UseExpenseEntrySubmitArgs = {
  date: string;
  categories: Array<{ _id: Id<"categories">; name: string; color: string }>;
  shopName: string;
  sourceAmount: string;
  isMultiMode: boolean;
  items: ExpenseItemState[];
  memo: string;
  difference: number | null;
  singleAmountNum: number;
  sourceAmountNum: number;
  setShopNameError: (error: string) => void;
  setSourceAmountError: (error: string) => void;
  setItemErrors: (errors: ExpenseItemEntryErrors[]) => void;
  setMemoError: (error: string) => void;
  resetAfterSave: () => void;
};

export function useExpenseEntrySubmit({
  date,
  categories: _categories,
  shopName,
  sourceAmount,
  isMultiMode,
  items,
  memo,
  difference,
  singleAmountNum,
  sourceAmountNum,
  setShopNameError,
  setSourceAmountError,
  setItemErrors,
  setMemoError,
  resetAfterSave,
}: UseExpenseEntrySubmitArgs) {
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [apiError, setApiError] = useState("");
  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string }>({
    open: false,
    message: "",
  });
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [pendingDifference, setPendingDifference] = useState(0);

  const createExpenseEntries = useMutation(api.expenseEntries.mutations.createExpenseEntries);

  const doSave = async () => {
    setStatus("submitting");
    setApiError("");

    const validation = prepareExpenseSubmission({
      isMultiMode,
      items,
      memo,
      singleAmountNum,
      sourceAmount,
      sourceAmountNum,
      shopName,
      setMemoError,
      setItemErrors,
      setApiError,
      setStatus,
    });
    if (!validation) return;

    try {
      await createExpenseEntries(
        buildCreateExpenseEntriesArgs({ date, shopName, sourceAmountNum, validation }),
      );

      // 保存成功 → リセット
      resetAfterSave();
      setStatus("idle");
      setSnackbar({ open: true, message: "支出項目を保存しました" });
    } catch (err) {
      setStatus("error");
      setApiError(
        err instanceof Error ? err.message : "保存に失敗しました。もう一度お試しください。",
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (
      !isMultiMode &&
      !validateSingleModeEntry({
        shopName,
        sourceAmount,
        setShopNameError,
        setSourceAmountError,
      })
    ) {
      return;
    }

    // 複数モード: 差額プラスなら確認ダイアログ
    if (isMultiMode && difference !== null && difference > 0) {
      setPendingDifference(difference);
      setShowConfirmDialog(true);
      return;
    }

    await doSave();
  };

  const handleConfirmSave = async () => {
    setShowConfirmDialog(false);
    await doSave();
  };

  const handleCancelConfirm = () => {
    setShowConfirmDialog(false);
    setStatus("idle");
  };

  return {
    status,
    apiError,
    snackbar,
    showConfirmDialog,
    pendingDifference,
    handleSubmit,
    handleConfirmSave,
    handleCancelConfirm,
    handleSnackbarClose: () => setSnackbar((prev) => ({ ...prev, open: false })),
  };
}
