import { api } from "../../../../convex/_generated/api";
import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import type { SnackbarCloseReason } from "@mui/material";
import type { Id } from "../../../../convex/_generated/dataModel";
import { formatYen } from "../../../../lib/domain/common/currency";
import {
  validateExpenseItems,
  validateExpenseMemoEntry,
  type ExpenseItemEntryErrors,
  type ExpenseItemEntryInput,
} from "../validation/expenseItems";
import type { ExpenseItemState } from "./useExpenseEntryMode";

type ItemValidationResult = ReturnType<typeof validateExpenseItems>;

type ExpenseSnackbarState = {
  open: boolean;
  message: string;
  severity: "success" | "error";
  undo?: {
    expenseEntryId: Id<"expenseEntries">;
    status: "idle" | "pending" | "success" | "failed";
  };
};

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
    setShopNameError("店舗名 / 支払先を入れると保存できます");
    hasError = true;
  }
  if (!sourceAmount || parseInt(sourceAmount, 10) <= 0) {
    setSourceAmountError("金額を入れると保存できます");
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
    setApiError("支出項目を 1 件入れると保存できます");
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
  onSaved?: (saved: { date: string }) => void;
  onUndoSuccess?: () => void;
};

/** 支出保存の進行・エラー・確認dialog状態を保持する。 */
function useExpenseSubmitState() {
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [apiError, setApiError] = useState("");
  const [snackbar, setSnackbar] = useState<ExpenseSnackbarState>({
    open: false,
    message: "",
    severity: "success",
  });
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [pendingDifference, setPendingDifference] = useState(0);
  const [saveCount, setSaveCount] = useState(0);
  return {
    apiError,
    pendingDifference,
    saveCount,
    setApiError,
    setPendingDifference,
    setSaveCount,
    setShowConfirmDialog,
    setSnackbar,
    setStatus,
    showConfirmDialog,
    snackbar,
    status,
  };
}

type ExpenseSaveInput = Pick<
  UseExpenseEntrySubmitArgs,
  | "date"
  | "isMultiMode"
  | "items"
  | "memo"
  | "shopName"
  | "singleAmountNum"
  | "sourceAmount"
  | "sourceAmountNum"
  | "resetAfterSave"
  | "setItemErrors"
  | "setMemoError"
  | "onSaved"
>;

/** 保存成功通知に出す店舗名 / 支払先と金額を組み立てる。 */
function buildSavedExpenseMessage({
  shopName,
  validation,
}: {
  shopName: string;
  validation: Extract<ItemValidationResult, { success: true }>;
}) {
  const totalAmountYen = validation.data.items.reduce((sum, item) => sum + item.amountYen, 0);
  const displayName = shopName.trim() || validation.data.items[0]?.title || "支出項目";
  return `${displayName} ${formatYen(totalAmountYen)}を保存しました`;
}

/** 検証済みの支出entryをConvexへ保存し、結果を画面状態へ反映する。 */
function useExpenseEntrySave({
  createExpenseEntries,
  input,
  isUndoInProgress,
  setApiError,
  setSaveCount,
  setSnackbar,
  setStatus,
}: {
  createExpenseEntries: (
    args: ReturnType<typeof buildCreateExpenseEntriesArgs>,
  ) => Promise<Id<"expenseEntries">[]>;
  input: ExpenseSaveInput;
  isUndoInProgress: boolean;
  setApiError: (error: string) => void;
  setSaveCount: React.Dispatch<React.SetStateAction<number>>;
  setSnackbar: React.Dispatch<React.SetStateAction<ExpenseSnackbarState>>;
  setStatus: (status: "idle" | "submitting" | "success" | "error") => void;
}) {
  return async () => {
    if (isUndoInProgress) return;

    setStatus("submitting");
    setApiError("");

    const validation = prepareExpenseSubmission({
      isMultiMode: input.isMultiMode,
      items: input.items,
      memo: input.memo,
      singleAmountNum: input.singleAmountNum,
      sourceAmount: input.sourceAmount,
      sourceAmountNum: input.sourceAmountNum,
      shopName: input.shopName,
      setMemoError: input.setMemoError,
      setItemErrors: input.setItemErrors,
      setApiError,
      setStatus,
    });
    if (!validation) return;

    try {
      const createdExpenseEntryIds = await createExpenseEntries(
        buildCreateExpenseEntriesArgs({
          date: input.date,
          shopName: input.shopName,
          sourceAmountNum: input.sourceAmountNum,
          validation,
        }),
      );

      // 保存成功 → リセット
      input.resetAfterSave();
      setStatus("idle");
      setSnackbar({
        open: true,
        message: buildSavedExpenseMessage({ shopName: input.shopName, validation }),
        severity: "success",
        ...(createdExpenseEntryIds.length === 1
          ? { undo: { expenseEntryId: createdExpenseEntryIds[0], status: "idle" as const } }
          : {}),
      });
      setSaveCount((prev) => prev + 1);
      input.onSaved?.({ date: input.date });
    } catch (err) {
      setStatus("error");
      setApiError(
        err instanceof Error ? err.message : "保存に失敗しました。もう一度お試しください。",
      );
    }
  };
}

/** 保存直後の支出を既存の削除mutationで取り消す操作を組み立てる。 */
function useExpenseEntryUndo({
  deleteExpenseEntry,
  onUndoSuccess,
  setSnackbar,
  snackbar,
}: {
  deleteExpenseEntry: (args: { expenseEntryId: Id<"expenseEntries"> }) => Promise<null>;
  onUndoSuccess?: () => void;
  setSnackbar: React.Dispatch<React.SetStateAction<ExpenseSnackbarState>>;
  snackbar: ExpenseSnackbarState;
}) {
  const undoRequestedForRef = useRef<Id<"expenseEntries"> | null>(null);

  return async () => {
    const undo = snackbar.undo;
    if (!undo || undo.status !== "idle" || undoRequestedForRef.current === undo.expenseEntryId) {
      return;
    }
    undoRequestedForRef.current = undo.expenseEntryId;
    setSnackbar((prev) =>
      prev.undo?.expenseEntryId === undo.expenseEntryId
        ? { ...prev, undo: { ...undo, status: "pending" } }
        : prev,
    );

    try {
      await deleteExpenseEntry({ expenseEntryId: undo.expenseEntryId });
      setSnackbar((prev) =>
        prev.undo?.expenseEntryId === undo.expenseEntryId
          ? { ...prev, open: false, undo: { ...undo, status: "success" } }
          : prev,
      );
      onUndoSuccess?.();
    } catch {
      setSnackbar((prev) =>
        prev.undo?.expenseEntryId === undo.expenseEntryId
          ? {
              ...prev,
              open: true,
              message: "保存の取り消しに失敗しました。支出は残っています。",
              severity: "error",
              undo: { ...undo, status: "failed" },
            }
          : prev,
      );
    }
  };
}

/** submit・差額確認・確認キャンセルの操作を組み立てる。 */
function useExpenseEntrySubmitActions({
  difference,
  doSave,
  isMultiMode,
  setPendingDifference,
  setShowConfirmDialog,
  setShopNameError,
  setSourceAmountError,
  setStatus,
  shopName,
  sourceAmount,
}: {
  difference: number | null;
  doSave: () => Promise<void>;
  isMultiMode: boolean;
  setPendingDifference: (difference: number) => void;
  setShowConfirmDialog: (open: boolean) => void;
  setShopNameError: (error: string) => void;
  setSourceAmountError: (error: string) => void;
  setStatus: (status: "idle" | "submitting" | "success" | "error") => void;
  shopName: string;
  sourceAmount: string;
}) {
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

  return { handleCancelConfirm, handleConfirmSave, handleSubmit };
}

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
  onSaved,
  onUndoSuccess,
}: UseExpenseEntrySubmitArgs) {
  const state = useExpenseSubmitState();
  const createExpenseEntries = useMutation(api.expenseEntries.mutations.createExpenseEntries);
  const deleteExpenseEntry = useMutation(api.expenseEntries.mutations.deleteExpenseEntry);
  const isUndoInProgress = state.snackbar.undo?.status === "pending";
  const doSave = useExpenseEntrySave({
    createExpenseEntries,
    input: {
      date,
      isMultiMode,
      items,
      memo,
      onSaved,
      resetAfterSave,
      setItemErrors,
      setMemoError,
      shopName,
      singleAmountNum,
      sourceAmount,
      sourceAmountNum,
    },
    isUndoInProgress,
    setApiError: state.setApiError,
    setSaveCount: state.setSaveCount,
    setSnackbar: state.setSnackbar,
    setStatus: state.setStatus,
  });
  const handleUndoSavedExpense = useExpenseEntryUndo({
    deleteExpenseEntry,
    onUndoSuccess,
    setSnackbar: state.setSnackbar,
    snackbar: state.snackbar,
  });
  const actions = useExpenseEntrySubmitActions({
    difference,
    doSave,
    isMultiMode,
    setPendingDifference: state.setPendingDifference,
    setShowConfirmDialog: state.setShowConfirmDialog,
    setShopNameError,
    setSourceAmountError,
    setStatus: state.setStatus,
    shopName,
    sourceAmount,
  });

  return {
    status: state.status,
    saveCount: state.saveCount,
    isUndoInProgress,
    apiError: state.apiError,
    snackbar: state.snackbar,
    showConfirmDialog: state.showConfirmDialog,
    pendingDifference: state.pendingDifference,
    ...actions,
    handleSnackbarClose: (
      _event?: React.SyntheticEvent<any> | Event | null,
      reason?: SnackbarCloseReason,
    ) => {
      if (reason === "clickaway") return;
      state.setSnackbar((prev) => ({ ...prev, open: false }));
    },
    handleUndoSavedExpense,
  };
}
