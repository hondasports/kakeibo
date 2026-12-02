import { getDraftItemWindowErrorMessage } from "../../receipt-review/utils/draftItemWindowError";
import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { ReceiptItem } from "../types/types";
import {
  buildSubmittedDraftItems,
  hasInvalidDetailedDraftItems,
  saveReceiptEdit,
  validateExpenseEditHeader,
} from "./expenseEntryEditSaveOperations";
import type { useExpenseEntryEditFormState } from "./useExpenseEntryEditFormState";

type EditFormState = ReturnType<typeof useExpenseEntryEditFormState>;

/** 支出・レシート編集の保存操作とエラー状態を管理する。 */
export function useExpenseEntryEditSave({
  receipt,
  form,
  onClose,
  onSaved,
}: {
  receipt: ReceiptItem | null;
  form: EditFormState;
  onClose: () => void;
  onSaved: () => void;
}) {
  const mutations = {
    updateExpenseEntry: useMutation(api.expenseEntries.mutations.updateExpenseEntry),
    updateReceipt: useMutation(api.receipts.crud.updateReceipt),
    updateRegisteredDraft: useMutation(api.aiExpenseDrafts.mutations.updateRegisteredDraft),
  };
  const [error, setError] = useState("");
  const [amountError, setAmountError] = useState("");
  const [titleError, setTitleError] = useState("");
  const [saving, setSaving] = useState(false);
  const [prevReceipt, setPrevReceipt] = useState<ReceiptItem | null>(null);
  if (prevReceipt !== receipt) {
    setPrevReceipt(receipt);
    if (receipt) {
      setError("");
      setAmountError("");
      setTitleError("");
    }
  }
  const { date, registrationMode, draftItems, draftItemsLoading } = form;

  const handleSave = async () => {
    if (!receipt) {
      return;
    }
    if (receipt.aiExpenseDraftId && registrationMode === "detailed" && draftItemsLoading) {
      return;
    }
    const header = validateExpenseEditHeader({
      amountYen: form.amountYen,
      title: form.title,
      setError,
      setAmountError,
      setTitleError,
    });
    if (!header) {
      return;
    }
    const parsedAmount = header.amountYen;
    if (!date.trim()) {
      setError("日付を入力してください。");
      return;
    }
    const submittedItems = buildSubmittedDraftItems(draftItems);
    if (
      hasInvalidDetailedDraftItems({
        receipt,
        registrationMode,
        parsedAmount,
        draftItems,
        submittedItems,
      })
    ) {
      setError("明細名、明細金額、カテゴリを確認してください。");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await saveReceiptEdit({
        mutations,
        form,
        receipt,
        parsedAmount,
        title: header.title,
        submittedItems,
      });
      onSaved();
      onClose();
    } catch (error) {
      setError(
        getDraftItemWindowErrorMessage(error) ??
          "保存に失敗しました。入力内容を確認して再度お試しください。",
      );
    } finally {
      setSaving(false);
    }
  };

  const isDraftItemsLoading = Boolean(
    receipt?.aiExpenseDraftId && registrationMode === "detailed" && draftItemsLoading,
  );

  return {
    error,
    amountError,
    setAmountError,
    titleError,
    setTitleError,
    saving,
    handleSave,
    isDraftItemsLoading,
  };
}
