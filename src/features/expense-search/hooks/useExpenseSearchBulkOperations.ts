import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { CategoryPreview } from "../../summary-shared/components/ReceiptRow";
import { useSpendingBulkSelection } from "../../summary-shared/hooks/useSpendingBulkSelection";
import type { ReceiptItem } from "../../summary-shared/types/types";

type BulkOperationOptions = {
  expenseItems: ReceiptItem[];
  selectionKey: string;
  refreshResults: () => void;
  setSaveMessage: (message: string) => void;
  setOperationError: (message: string) => void;
};

/** 支出明細の選択状態と一括カテゴリ変更・削除を管理する。 */
export function useExpenseSearchBulkOperations({
  expenseItems,
  selectionKey,
  refreshResults,
  setSaveMessage,
  setOperationError,
}: BulkOperationOptions) {
  const [bulkCategoryOpen, setBulkCategoryOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [previewCategory, setPreviewCategory] = useState<CategoryPreview | null>(null);
  const bulkUpdateSpendingCategories = useMutation(
    api.expenseEntries.mutations.bulkUpdateSpendingCategories,
  );
  const bulkDeleteSpendingRecords = useMutation(
    api.expenseEntries.mutations.bulkDeleteSpendingRecords,
  );
  // 適用条件が変わると表示対象が変わるため、選択状態は適用条件単位で持つ。
  const selection = useSpendingBulkSelection(expenseItems, selectionKey);

  const changeCategory = async (categoryId: string) => {
    setBulkSaving(true);
    setOperationError("");
    try {
      const result = await bulkUpdateSpendingCategories({
        expenseEntryIds: selection.selectedIds.expenseEntryIds as Id<"expenseEntries">[],
        receiptIds: selection.selectedIds.receiptIds as Id<"receipts">[],
        categoryId: categoryId as Id<"categories">,
      });
      setBulkCategoryOpen(false);
      setPreviewCategory(null);
      selection.clearSelection();
      setSaveMessage(`明細${result.updatedCount}件のカテゴリを変更しました。`);
      refreshResults();
    } catch {
      setOperationError("カテゴリの一括変更に失敗しました。時間をおいて再度お試しください。");
    } finally {
      setBulkSaving(false);
    }
  };

  const deleteSelected = async () => {
    setBulkSaving(true);
    setOperationError("");
    try {
      const result = await bulkDeleteSpendingRecords({
        expenseEntryIds: selection.selectedIds.expenseEntryIds as Id<"expenseEntries">[],
        receiptIds: selection.selectedIds.receiptIds as Id<"receipts">[],
      });
      setBulkDeleteOpen(false);
      selection.clearSelection();
      setSaveMessage(`明細${result.deletedCount}件を削除しました。`);
      refreshResults();
    } catch {
      setOperationError("一括削除に失敗しました。時間をおいて再度お試しください。");
    } finally {
      setBulkSaving(false);
    }
  };

  return {
    bulkCategoryOpen,
    bulkDeleteOpen,
    bulkSaving,
    previewCategory,
    selection,
    cancelBulkCategory: () => {
      setBulkCategoryOpen(false);
      setPreviewCategory(null);
    },
    cancelBulkDelete: () => setBulkDeleteOpen(false),
    changeCategory,
    deleteSelected,
    openBulkCategory: () => setBulkCategoryOpen(true),
    openBulkDelete: () => setBulkDeleteOpen(true),
    setPreviewCategory,
  };
}
