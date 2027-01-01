import { useState } from "react";
import { useRecordDelete } from "../../summary-shared/hooks/useRecordDelete";
import type { ReceiptItem } from "../../summary-shared/types/types";

/** 月次明細の編集・削除ダイアログ状態と削除保存を管理する。 */
export function useMonthlyRecordActions() {
  const [editingReceipt, setEditingReceipt] = useState<ReceiptItem | null>(null);
  const [saveMessage, setSaveMessage] = useState("");
  const {
    confirmDelete: handleConfirmDelete,
    deleteError,
    deleteSaving,
    deletingReceipt,
    setDeleteError,
    setDeletingReceipt,
  } = useRecordDelete({ setSaveMessage });

  return {
    editingReceipt,
    setEditingReceipt,
    deletingReceipt,
    setDeletingReceipt,
    deleteSaving,
    deleteError,
    setDeleteError,
    saveMessage,
    setSaveMessage,
    handleConfirmDelete,
  };
}
