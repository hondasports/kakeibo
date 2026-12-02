import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { CategoryPreview } from "../../summary-shared/components/ReceiptRow";
import type { ReceiptItem } from "../../summary-shared/types/types";
import type { useWeeklyBulkSelection } from "./useWeeklyBulkSelection";

type BulkSelection = ReturnType<typeof useWeeklyBulkSelection>;

/** 週次明細の編集・削除・一括操作の状態と保存処理を管理する。 */
export function useWeeklyRecordActions({ bulkSelection }: { bulkSelection: BulkSelection }) {
  const [editingReceipt, setEditingReceipt] = useState<ReceiptItem | null>(null);
  const [deletingReceipt, setDeletingReceipt] = useState<ReceiptItem | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [bulkCategoryOpen, setBulkCategoryOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [previewCategory, setPreviewCategory] = useState<CategoryPreview | null>(null);

  const deleteExpenseEntry = useMutation(api.expenseEntries.mutations.deleteExpenseEntry);
  const deleteReceipt = useMutation(api.receipts.crud.deleteReceipt);
  const bulkUpdateSpendingCategories = useMutation(
    api.expenseEntries.mutations.bulkUpdateSpendingCategories,
  );
  const bulkDeleteSpendingRecords = useMutation(
    api.expenseEntries.mutations.bulkDeleteSpendingRecords,
  );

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

  const handleBulkChangeCategory = async (categoryId: string) => {
    setBulkSaving(true);
    setDeleteError("");
    try {
      const result = await bulkUpdateSpendingCategories({
        expenseEntryIds: bulkSelection.selectedIds.expenseEntryIds as Id<"expenseEntries">[],
        receiptIds: bulkSelection.selectedIds.receiptIds as Id<"receipts">[],
        categoryId: categoryId as Id<"categories">,
      });
      setBulkCategoryOpen(false);
      setPreviewCategory(null);
      bulkSelection.clearSelection();
      setSaveMessage(`明細${result.updatedCount}件のカテゴリを変更しました。`);
    } catch {
      setDeleteError("カテゴリの一括変更に失敗しました。時間をおいて再度お試しください。");
    } finally {
      setBulkSaving(false);
    }
  };

  const handleBulkDelete = async () => {
    setBulkSaving(true);
    setDeleteError("");
    try {
      const result = await bulkDeleteSpendingRecords({
        expenseEntryIds: bulkSelection.selectedIds.expenseEntryIds as Id<"expenseEntries">[],
        receiptIds: bulkSelection.selectedIds.receiptIds as Id<"receipts">[],
      });
      setBulkDeleteOpen(false);
      bulkSelection.clearSelection();
      setSaveMessage(`明細${result.deletedCount}件を削除しました。`);
    } catch {
      setDeleteError("一括削除に失敗しました。時間をおいて再度お試しください。");
    } finally {
      setBulkSaving(false);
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
    bulkCategoryOpen,
    setBulkCategoryOpen,
    bulkDeleteOpen,
    setBulkDeleteOpen,
    bulkSaving,
    previewCategory,
    setPreviewCategory,
    handleConfirmDelete,
    handleBulkChangeCategory,
    handleBulkDelete,
  };
}
