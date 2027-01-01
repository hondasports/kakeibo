import { useState } from "react";
import { useRecordDelete } from "../../summary-shared/hooks/useRecordDelete";
import type { ReceiptItem } from "../../summary-shared/types/types";

/** 履歴レコードの編集・削除・保存通知を管理する。 */
export function useExpenseSearchRecordOperations(refreshResults: () => void) {
  const [editingReceipt, setEditingReceipt] = useState<ReceiptItem | null>(null);
  const [saveMessage, setSaveMessage] = useState("");
  const {
    confirmDelete,
    deleteError,
    deleteSaving,
    deletingReceipt,
    setDeleteError,
    setDeletingReceipt,
  } = useRecordDelete({ onDeleted: refreshResults, setSaveMessage });

  return {
    editingReceipt,
    deletingReceipt,
    deleteSaving,
    deleteError,
    saveMessage,
    cancelDelete: () => {
      setDeletingReceipt(null);
      setDeleteError("");
    },
    clearDeleteError: () => setDeleteError(""),
    closeEdit: () => setEditingReceipt(null),
    setDeleteError,
    confirmDelete,
    markEditSaved: () => {
      setSaveMessage("変更を保存しました。");
      refreshResults();
    },
    setSaveMessage,
    startDelete: (receipt: ReceiptItem) => {
      setDeleteError("");
      setDeletingReceipt(receipt);
    },
    startEdit: setEditingReceipt,
  };
}
