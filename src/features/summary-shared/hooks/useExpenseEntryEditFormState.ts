import { useState } from "react";
import type { AiExpenseRegistrationMode } from "../../../../lib/domain/aiExpenseDrafts/receiptDataContract";
import type { ReceiptItem } from "../types/types";
import { getEditableReceiptTitle } from "../components/ExpenseEntryEditDialog";
import type { EditableDraftItem } from "../components/ExpenseEntryDraftItemsEditor";

/** 編集ダイアログのフォーム値をreceiptへ同期する。 */
export function useExpenseEntryEditFormState(receipt: ReceiptItem | null) {
  const [date, setDate] = useState("");
  const [amountYen, setAmountYen] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [title, setTitle] = useState("");
  const [memo, setMemo] = useState("");
  const [registrationMode, setRegistrationMode] = useState<AiExpenseRegistrationMode>("detailed");
  const [draftItems, setDraftItems] = useState<EditableDraftItem[]>([]);
  const [draftItemsLoading, setDraftItemsLoading] = useState(false);

  const [prevReceipt, setPrevReceipt] = useState<ReceiptItem | null>(null);
  if (prevReceipt !== receipt) {
    setPrevReceipt(receipt);
    if (receipt) {
      setDate(receipt.date);
      setAmountYen(
        String(
          receipt.aiExpenseDraftId
            ? (receipt.receiptTotalAmountYen ?? receipt.amountYen)
            : receipt.amountYen,
        ),
      );
      setCategoryId(receipt.categoryId);
      setTitle(getEditableReceiptTitle(receipt));
      setMemo(receipt.memo ?? "");
      setRegistrationMode(receipt.registrationMode ?? "detailed");
      setDraftItems([]);
      setDraftItemsLoading(Boolean(receipt.aiExpenseDraftId));
    }
  }

  return {
    date,
    setDate,
    amountYen,
    setAmountYen,
    categoryId,
    setCategoryId,
    title,
    setTitle,
    memo,
    setMemo,
    registrationMode,
    setRegistrationMode,
    draftItems,
    setDraftItems,
    draftItemsLoading,
    setDraftItemsLoading,
  };
}
