import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { CategoryPreview } from "../../summary-shared/components/ReceiptRow";
import type { ReceiptItem } from "../../summary-shared/types/types";
import type { useWeeklyBulkSelection } from "./useWeeklyBulkSelection";

type BulkSelection = ReturnType<typeof useWeeklyBulkSelection>;

/** 週次明細操作のdialog・保存・feedback状態を保持する。 */
function useWeeklyRecordActionState() {
  const [editingReceipt, setEditingReceipt] = useState<ReceiptItem | null>(null);
  const [deletingReceipt, setDeletingReceipt] = useState<ReceiptItem | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [bulkCategoryOpen, setBulkCategoryOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [previewCategory, setPreviewCategory] = useState<CategoryPreview | null>(null);
  return {
    bulkCategoryOpen,
    bulkDeleteOpen,
    bulkSaving,
    deleteError,
    deleteSaving,
    deletingReceipt,
    editingReceipt,
    previewCategory,
    saveMessage,
    setBulkCategoryOpen,
    setBulkDeleteOpen,
    setBulkSaving,
    setDeleteError,
    setDeleteSaving,
    setDeletingReceipt,
    setEditingReceipt,
    setPreviewCategory,
    setSaveMessage,
  };
}

/** 週次明細操作に使うConvex mutationを束ねる。 */
function useWeeklyRecordMutations() {
  return {
    deleteExpenseEntry: useMutation(api.expenseEntries.mutations.deleteExpenseEntry),
    deleteReceipt: useMutation(api.receipts.crud.deleteReceipt),
    bulkUpdateSpendingCategories: useMutation(
      api.expenseEntries.mutations.bulkUpdateSpendingCategories,
    ),
    bulkDeleteSpendingRecords: useMutation(api.expenseEntries.mutations.bulkDeleteSpendingRecords),
  };
}

type WeeklyRecordMutations = ReturnType<typeof useWeeklyRecordMutations>;

/** 選択中の支出entryまたはレシートを削除するhandlerを作る。 */
function createConfirmDelete({
  mutations,
  setDeleteError,
  setDeleteSaving,
  setDeletingReceipt,
  setSaveMessage,
  deletingReceipt,
}: {
  mutations: Pick<WeeklyRecordMutations, "deleteExpenseEntry" | "deleteReceipt">;
  setDeleteError: (error: string) => void;
  setDeleteSaving: (saving: boolean) => void;
  setDeletingReceipt: (receipt: ReceiptItem | null) => void;
  setSaveMessage: (message: string) => void;
  deletingReceipt: ReceiptItem | null;
}) {
  return async () => {
    if (!deletingReceipt) {
      return;
    }
    setDeleteSaving(true);
    setDeleteError("");
    try {
      if (deletingReceipt.recordType === "expenseEntry") {
        await mutations.deleteExpenseEntry({
          expenseEntryId: deletingReceipt._id as Id<"expenseEntries">,
        });
      } else {
        await mutations.deleteReceipt({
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
}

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
  const handleConfirmDelete = createConfirmDelete({
    mutations,
    setDeleteError: state.setDeleteError,
    setDeleteSaving: state.setDeleteSaving,
    setDeletingReceipt: state.setDeletingReceipt,
    setSaveMessage: state.setSaveMessage,
    deletingReceipt: state.deletingReceipt,
  });
  const handleBulkChangeCategory = createBulkChangeCategory({
    bulkSelection,
    mutations,
    setBulkCategoryOpen: state.setBulkCategoryOpen,
    setBulkSaving: state.setBulkSaving,
    setDeleteError: state.setDeleteError,
    setPreviewCategory: state.setPreviewCategory,
    setSaveMessage: state.setSaveMessage,
  });
  const handleBulkDelete = createBulkDelete({
    bulkSelection,
    mutations,
    setBulkDeleteOpen: state.setBulkDeleteOpen,
    setBulkSaving: state.setBulkSaving,
    setDeleteError: state.setDeleteError,
    setSaveMessage: state.setSaveMessage,
  });

  return {
    editingReceipt: state.editingReceipt,
    setEditingReceipt: state.setEditingReceipt,
    deletingReceipt: state.deletingReceipt,
    setDeletingReceipt: state.setDeletingReceipt,
    deleteSaving: state.deleteSaving,
    deleteError: state.deleteError,
    setDeleteError: state.setDeleteError,
    saveMessage: state.saveMessage,
    setSaveMessage: state.setSaveMessage,
    bulkCategoryOpen: state.bulkCategoryOpen,
    setBulkCategoryOpen: state.setBulkCategoryOpen,
    bulkDeleteOpen: state.bulkDeleteOpen,
    setBulkDeleteOpen: state.setBulkDeleteOpen,
    bulkSaving: state.bulkSaving,
    previewCategory: state.previewCategory,
    setPreviewCategory: state.setPreviewCategory,
    handleConfirmDelete,
    handleBulkChangeCategory,
    handleBulkDelete,
  };
}
