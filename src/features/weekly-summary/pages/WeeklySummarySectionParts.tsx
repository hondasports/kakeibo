import { Alert, Button, Snackbar, Stack } from "@mui/material";
import { ExpenseBulkCategoryDialog } from "../../summary-shared/components/ExpenseBulkCategoryDialog";
import { ExpenseBulkDeleteDialog } from "../../summary-shared/components/ExpenseBulkDeleteDialog";
import { ExpenseEntryDeleteDialog } from "../../summary-shared/components/ExpenseEntryDeleteDialog";
import { ExpenseEntryEditDialog } from "../../summary-shared/components/ExpenseEntryEditDialog";
import type { useWeeklyBulkSelection } from "../hooks/useWeeklyBulkSelection";
import type { useWeeklyRecordActions } from "../hooks/useWeeklyRecordActions";
import type { useWeeklySummaryData } from "../hooks/useWeeklySummaryData";

type BulkSelection = ReturnType<typeof useWeeklyBulkSelection>;
type RecordActions = ReturnType<typeof useWeeklyRecordActions>;
type SummaryData = ReturnType<typeof useWeeklySummaryData>;

/** カテゴリ取得失敗と再試行操作を表示する。 */
export function WeeklyCategoryLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <Stack spacing={1.5}>
      <Alert severity="error" variant="outlined">
        カテゴリを読み込めませんでした。カテゴリの変更はできません。
      </Alert>
      <Button onClick={onRetry} sx={{ alignSelf: "flex-start" }} variant="outlined">
        再試行
      </Button>
    </Stack>
  );
}

/** 削除失敗を表示する。 */
export function WeeklyDeleteErrorAlert({ error, onClose }: { error: string; onClose: () => void }) {
  return (
    <Alert severity="error" variant="outlined" onClose={onClose}>
      {error}
    </Alert>
  );
}

/** 週次レコードの個別編集・削除ダイアログを表示する。 */
export function WeeklyEntryRecordDialogs({
  categories,
  recordActions,
}: {
  categories: SummaryData["categories"];
  recordActions: RecordActions;
}) {
  return (
    <>
      <ExpenseEntryEditDialog
        categories={categories}
        open={recordActions.editingReceipt !== null}
        receipt={recordActions.editingReceipt}
        onClose={() => recordActions.setEditingReceipt(null)}
        onSaved={() => recordActions.setSaveMessage("変更を保存しました。")}
      />

      <ExpenseEntryDeleteDialog
        open={recordActions.deletingReceipt !== null}
        saving={recordActions.deleteSaving}
        onCancel={() => recordActions.setDeletingReceipt(null)}
        onConfirm={() => void recordActions.handleConfirmDelete()}
      />
    </>
  );
}

/** 週次レコードの一括操作ダイアログを表示する。 */
export function WeeklyBulkRecordDialogs({
  bulkSelection,
  categories,
  recordActions,
}: {
  bulkSelection: BulkSelection;
  categories: SummaryData["categories"];
  recordActions: RecordActions;
}) {
  return (
    <>
      <ExpenseBulkCategoryDialog
        categories={categories}
        open={recordActions.bulkCategoryOpen}
        saving={recordActions.bulkSaving}
        selectedReceipts={bulkSelection.selectedReceipts}
        onCancel={() => {
          recordActions.setBulkCategoryOpen(false);
          recordActions.setPreviewCategory(null);
        }}
        onConfirm={(categoryId) => void recordActions.handleBulkChangeCategory(categoryId)}
        onPreviewCategory={recordActions.setPreviewCategory}
      />

      <ExpenseBulkDeleteDialog
        open={recordActions.bulkDeleteOpen}
        saving={recordActions.bulkSaving}
        selectedCount={bulkSelection.selectedCount}
        onCancel={() => recordActions.setBulkDeleteOpen(false)}
        onConfirm={() => void recordActions.handleBulkDelete()}
      />
    </>
  );
}

/** 週次レコード保存成功を通知する。 */
export function WeeklySaveMessageSnackbar({ recordActions }: { recordActions: RecordActions }) {
  return (
    <Snackbar
      anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      autoHideDuration={3000}
      message={recordActions.saveMessage}
      onClose={() => recordActions.setSaveMessage("")}
      open={recordActions.saveMessage.length > 0}
    />
  );
}
