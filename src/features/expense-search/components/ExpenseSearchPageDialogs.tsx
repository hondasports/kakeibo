import { Snackbar } from "@mui/material";
import { ExpenseBulkCategoryDialog } from "../../summary-shared/components/ExpenseBulkCategoryDialog";
import { ExpenseBulkDeleteDialog } from "../../summary-shared/components/ExpenseBulkDeleteDialog";
import { ExpenseEntryDeleteDialog } from "../../summary-shared/components/ExpenseEntryDeleteDialog";
import { ExpenseEntryEditDialog } from "../../summary-shared/components/ExpenseEntryEditDialog";
import type { CategoryOption } from "../../summary-shared/components/ExpenseEntryDraftItemsEditor";
import type { CategoryPreview } from "../../summary-shared/components/ReceiptRow";
import type { ReceiptItem } from "../../summary-shared/types/types";

type ExpenseSearchPageDialogsProps = {
  bulkCategoryOpen: boolean;
  bulkDeleteOpen: boolean;
  bulkSaving: boolean;
  categories: CategoryOption[];
  deleteError: string;
  deleteSaving: boolean;
  deletingReceipt: ReceiptItem | null;
  editingReceipt: ReceiptItem | null;
  saveMessage: string;
  selectedCount: number;
  selectedReceipts: ReceiptItem[];
  onBulkCategoryCancel: () => void;
  onBulkCategoryConfirm: (categoryId: string) => void;
  onBulkDeleteCancel: () => void;
  onBulkDeleteConfirm: () => void;
  onDeleteCancel: () => void;
  onDeleteConfirm: () => void;
  onEditClose: () => void;
  onEditSaved: () => void;
  onPreviewCategory: (category: CategoryPreview | null) => void;
  onSaveMessageClose: () => void;
};

/** 履歴検索の編集・削除・一括操作ダイアログと保存通知をまとめて配置する。 */
export function ExpenseSearchPageDialogs({
  bulkCategoryOpen,
  bulkDeleteOpen,
  bulkSaving,
  categories,
  deleteError,
  deleteSaving,
  deletingReceipt,
  editingReceipt,
  saveMessage,
  selectedCount,
  selectedReceipts,
  onBulkCategoryCancel,
  onBulkCategoryConfirm,
  onBulkDeleteCancel,
  onBulkDeleteConfirm,
  onDeleteCancel,
  onDeleteConfirm,
  onEditClose,
  onEditSaved,
  onPreviewCategory,
  onSaveMessageClose,
}: ExpenseSearchPageDialogsProps) {
  return (
    <>
      <ExpenseEntryEditDialog
        categories={categories}
        open={editingReceipt !== null}
        receipt={editingReceipt}
        onClose={onEditClose}
        onSaved={onEditSaved}
      />

      <ExpenseEntryDeleteDialog
        error={deleteError || undefined}
        impactMessage="削除すると元に戻せません。各サマリーの集計からも外れます。"
        open={deletingReceipt !== null}
        saving={deleteSaving}
        onCancel={onDeleteCancel}
        onConfirm={onDeleteConfirm}
      />

      <ExpenseBulkCategoryDialog
        categories={categories}
        open={bulkCategoryOpen}
        saving={bulkSaving}
        selectedReceipts={selectedReceipts}
        onCancel={onBulkCategoryCancel}
        onConfirm={onBulkCategoryConfirm}
        onPreviewCategory={onPreviewCategory}
      />

      <ExpenseBulkDeleteDialog
        open={bulkDeleteOpen}
        saving={bulkSaving}
        selectedCount={selectedCount}
        impactMessage="削除すると元に戻せません。各サマリーの集計からも外れます。"
        onCancel={onBulkDeleteCancel}
        onConfirm={onBulkDeleteConfirm}
      />

      <Snackbar
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        autoHideDuration={3000}
        message={saveMessage}
        onClose={onSaveMessageClose}
        open={saveMessage.length > 0}
      />
    </>
  );
}
