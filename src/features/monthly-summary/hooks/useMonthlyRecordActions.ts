import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { ReceiptItem } from "../../summary-shared/types/types";

/** 月次明細の編集・削除ダイアログ状態と削除保存を管理する。 */
export function useMonthlyRecordActions() {
  const [editingReceipt, setEditingReceipt] = useState<ReceiptItem | null>(null);
  const [deletingReceipt, setDeletingReceipt] = useState<ReceiptItem | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const deleteExpenseEntry = useMutation(api.expenseEntries.mutations.deleteExpenseEntry);
  const deleteReceipt = useMutation(api.receipts.crud.deleteReceipt);

  const handleConfirmDelete = async () => {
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
    } catch {
      setDeleteError("削除に失敗しました。時間をおいて再度お試しください。");
    } finally {
      setDeleteSaving(false);
    }
  };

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
