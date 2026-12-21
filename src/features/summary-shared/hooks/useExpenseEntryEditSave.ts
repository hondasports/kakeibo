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

type SaveErrorState = {
  amountError: string;
  dateError: string;
  error: string;
  saving: boolean;
  setAmountError: (error: string) => void;
  setDateError: (error: string) => void;
  setError: (error: string) => void;
  setSaving: (saving: boolean) => void;
  setTitleError: (error: string) => void;
  titleError: string;
};

/** 編集対象が変わったときだけ保存エラー状態を初期化する。 */
function useExpenseEntryEditSaveState(receipt: ReceiptItem | null): SaveErrorState {
  const [error, setError] = useState("");
  const [amountError, setAmountError] = useState("");
  const [dateError, setDateError] = useState("");
  const [titleError, setTitleError] = useState("");
  const [saving, setSaving] = useState(false);
  const [prevReceipt, setPrevReceipt] = useState<ReceiptItem | null>(null);
  if (prevReceipt !== receipt) {
    setPrevReceipt(receipt);
    if (receipt) {
      setError("");
      setAmountError("");
      setDateError("");
      setTitleError("");
    }
  }
  return {
    amountError,
    dateError,
    error,
    saving,
    setAmountError,
    setDateError,
    setError,
    setSaving,
    setTitleError,
    titleError,
  };
}

/** 保存前validationを行い、保存用の金額・件名・明細を返す。 */
function prepareExpenseEntryEditSave({
  form,
  receipt,
  setAmountError,
  setDateError,
  setError,
  setTitleError,
}: {
  form: EditFormState;
  receipt: ReceiptItem;
  setAmountError: (error: string) => void;
  setDateError: (error: string) => void;
  setError: (error: string) => void;
  setTitleError: (error: string) => void;
}) {
  const { date, registrationMode, draftItems, draftItemsLoading } = form;
  if (receipt.aiExpenseDraftId && registrationMode === "detailed" && draftItemsLoading) {
    return null;
  }
  const header = validateExpenseEditHeader({
    amountYen: form.amountYen,
    title: form.title,
    setError,
    setAmountError,
    setTitleError,
  });
  if (!header) {
    return null;
  }
  const parsedAmount = header.amountYen;
  if (!date.trim()) {
    setDateError("日付を入れると保存できます");
    return null;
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
    setError("明細名・明細金額・カテゴリを入れると保存できます");
    return null;
  }
  return { parsedAmount, submittedItems, title: header.title };
}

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
  const saveState = useExpenseEntryEditSaveState(receipt);
  const {
    amountError,
    dateError,
    error,
    saving,
    setAmountError,
    setDateError,
    setError,
    setSaving,
    setTitleError,
    titleError,
  } = saveState;
  const { registrationMode, draftItemsLoading } = form;

  /** validation済みの編集内容を保存して画面を閉じる。 */
  const savePreparedEdit = async ({
    parsedAmount,
    submittedItems,
    title,
  }: NonNullable<ReturnType<typeof prepareExpenseEntryEditSave>>) => {
    if (!receipt) return;
    setSaving(true);
    setError("");
    try {
      await saveReceiptEdit({
        mutations,
        form,
        receipt,
        parsedAmount,
        title,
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

  /** 編集内容をvalidationして保存する。 */
  const handleSave = async () => {
    if (!receipt) {
      return;
    }
    const prepared = prepareExpenseEntryEditSave({
      form,
      receipt,
      setAmountError,
      setDateError,
      setError,
      setTitleError,
    });
    if (!prepared) return;
    await savePreparedEdit(prepared);
  };

  const isDraftItemsLoading = Boolean(
    receipt?.aiExpenseDraftId && registrationMode === "detailed" && draftItemsLoading,
  );

  return {
    error,
    amountError,
    dateError,
    setAmountError,
    setDateError,
    titleError,
    setTitleError,
    saving,
    handleSave,
    isDraftItemsLoading,
  };
}
