import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { CategoryPreview } from "../../summary-shared/components/ReceiptRow";
import { useRecordDelete } from "../../summary-shared/hooks/useRecordDelete";
import type { ReceiptItem } from "../../summary-shared/types/types";
import type { useWeeklyBulkSelection } from "./useWeeklyBulkSelection";

type BulkSelection = ReturnType<typeof useWeeklyBulkSelection>;

/** 週次明細操作のdialog・保存・feedback状態を保持する。 */
function useWeeklyRecordActionState() {
  const [editingReceipt, setEditingReceipt] = useState<ReceiptItem | null>(null);
  const [saveMessage, setSaveMessage] = useState("");
  const [bulkCategoryOpen, setBulkCategoryOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [previewCategory, setPreviewCategory] = useState<CategoryPreview | null>(null);
  return {
    bulkCategoryOpen,
    bulkDeleteOpen,
    bulkSaving,
    editingReceipt,
    previewCategory,
    saveMessage,
    setBulkCategoryOpen,
    setBulkDeleteOpen,
    setBulkSaving,
    setEditingReceipt,
    setPreviewCategory,
    setSaveMessage,
  };
}

/** 週次明細操作に使うConvex mutationを束ねる。 */
function useWeeklyRecordMutations() {
  return {
    bulkUpdateSpendingCategories: useMutation(
      api.expenseEntries.mutations.bulkUpdateSpendingCategories,
    ),
    bulkDeleteSpendingRecords: useMutation(api.expenseEntries.mutations.bulkDeleteSpendingRecords),
  };
}

type WeeklyRecordMutations = ReturnType<typeof useWeeklyRecordMutations>;

/** 選択明細のカテゴリを一括変更するhandlerを作る。 */
function createBulkChangeCategory({
  bulkSelection,
  mutations,
  setBulkCategoryOpen,
  setBulkSaving,
  setDeleteError,
  setPreviewCategory,
  setSaveMessage,
}: {
  bulkSelection: BulkSelection;
  mutations: Pick<WeeklyRecordMutations, "bulkUpdateSpendingCategories">;
  setBulkCategoryOpen: (open: boolean) => void;
  setBulkSaving: (saving: boolean) => void;
  setDeleteError: (error: string) => void;
  setPreviewCategory: (category: CategoryPreview | null) => void;
  setSaveMessage: (message: string) => void;
}) {
  return async (categoryId: string) => {
    setBulkSaving(true);
    setDeleteError("");
    try {
      const result = await mutations.bulkUpdateSpendingCategories({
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
}

/** 選択明細を一括削除するhandlerを作る。 */
function createBulkDelete({
  bulkSelection,
  mutations,
  setBulkDeleteOpen,
  setBulkSaving,
  setDeleteError,
  setSaveMessage,
}: {
  bulkSelection: BulkSelection;
  mutations: Pick<WeeklyRecordMutations, "bulkDeleteSpendingRecords">;
  setBulkDeleteOpen: (open: boolean) => void;
  setBulkSaving: (saving: boolean) => void;
  setDeleteError: (error: string) => void;
  setSaveMessage: (message: string) => void;
}) {
  return async () => {
    setBulkSaving(true);
    setDeleteError("");
    try {
      const result = await mutations.bulkDeleteSpendingRecords({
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
}

/** 週次明細の編集・削除・一括操作の状態と保存処理を管理する。 */
export function useWeeklyRecordActions({ bulkSelection }: { bulkSelection: BulkSelection }) {
  const state = useWeeklyRecordActionState();
  const mutations = useWeeklyRecordMutations();
  const recordDelete = useRecordDelete({ setSaveMessage: state.setSaveMessage });
  const { setDeleteError } = recordDelete;
  const handleBulkChangeCategory = createBulkChangeCategory({
    bulkSelection,
    mutations,
    setBulkCategoryOpen: state.setBulkCategoryOpen,
    setBulkSaving: state.setBulkSaving,
    setDeleteError,
    setPreviewCategory: state.setPreviewCategory,
    setSaveMessage: state.setSaveMessage,
  });
  const handleBulkDelete = createBulkDelete({
    bulkSelection,
    mutations,
    setBulkDeleteOpen: state.setBulkDeleteOpen,
    setBulkSaving: state.setBulkSaving,
    setDeleteError,
    setSaveMessage: state.setSaveMessage,
  });

  return {
    editingReceipt: state.editingReceipt,
    setEditingReceipt: state.setEditingReceipt,
    deletingReceipt: recordDelete.deletingReceipt,
    setDeletingReceipt: recordDelete.setDeletingReceipt,
    deleteSaving: recordDelete.deleteSaving,
    deleteError: recordDelete.deleteError,
    setDeleteError,
    saveMessage: state.saveMessage,
    setSaveMessage: state.setSaveMessage,
    bulkCategoryOpen: state.bulkCategoryOpen,
    setBulkCategoryOpen: state.setBulkCategoryOpen,
    bulkDeleteOpen: state.bulkDeleteOpen,
    setBulkDeleteOpen: state.setBulkDeleteOpen,
    bulkSaving: state.bulkSaving,
    previewCategory: state.previewCategory,
    setPreviewCategory: state.setPreviewCategory,
    handleConfirmDelete: recordDelete.confirmDelete,
    handleBulkChangeCategory,
    handleBulkDelete,
  };
}
