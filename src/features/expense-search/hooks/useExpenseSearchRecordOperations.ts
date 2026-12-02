import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { ReceiptItem } from "../../summary-shared/types/types";

/** 履歴レコードの編集・削除・保存通知を管理する。 */
export function useExpenseSearchRecordOperations(refreshResults: () => void) {
  const [editingReceipt, setEditingReceipt] = useState<ReceiptItem | null>(null);
  const [deletingReceipt, setDeletingReceipt] = useState<ReceiptItem | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const deleteExpenseEntry = useMutation(api.expenseEntries.mutations.deleteExpenseEntry);
  const deleteReceipt = useMutation(api.receipts.crud.deleteReceipt);

  const confirmDelete = async () => {
    if (!deletingReceipt) {
      return;
    }
    setDeleteSaving(true);
    setDeleteError("");
    try {
      if (deletingReceipt.recordType === "expenseEntry") {
        await deleteExpenseEntry({
          expenseEntryId: deletingReceipt._id as Id<"expenseEntries">,
        });
      } else {
        await deleteReceipt({
          receiptId: deletingReceipt._id as Id<"receipts">,
        });
      }
      setDeletingReceipt(null);
      setSaveMessage("記録を削除しました。");
      refreshResults();
    } catch {
      setDeleteError("削除に失敗しました。時間をおいて再度お試しください。");
    } finally {
      setDeleteSaving(false);
    }
  };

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
