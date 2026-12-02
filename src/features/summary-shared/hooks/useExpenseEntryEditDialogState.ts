import type { ReceiptItem } from "../types/types";
import { useExpenseEntryEditFormState } from "./useExpenseEntryEditFormState";
import { useExpenseEntryEditSave } from "./useExpenseEntryEditSave";

/** 支出・レシート編集ダイアログのフォーム状態と保存操作を束ねる。 */
export function useExpenseEntryEditDialogState({
  receipt,
  onClose,
  onSaved,
}: {
  receipt: ReceiptItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const form = useExpenseEntryEditFormState(receipt);
  const save = useExpenseEntryEditSave({ receipt, form, onClose, onSaved });
  return { ...form, ...save };
}
