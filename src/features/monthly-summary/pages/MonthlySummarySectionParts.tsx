import { Alert, Button, Snackbar, Stack, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { ExpenseEntryDeleteDialog } from "../../summary-shared/components/ExpenseEntryDeleteDialog";
import { ExpenseEntryEditDialog } from "../../summary-shared/components/ExpenseEntryEditDialog";
import { IncomeListCard } from "../../summary-shared/components/IncomeListCard";
import { ReceiptListCard } from "../../summary-shared/components/ReceiptListCard";
import { incomeItemToReceiptItem } from "../../summary-shared/types/types";
import type { useMonthlyDateSelection } from "../hooks/useMonthlyDateSelection";
import type { useMonthlyRecordActions } from "../hooks/useMonthlyRecordActions";
import type { useMonthlySummaryData } from "../hooks/useMonthlySummaryData";

type SummaryData = ReturnType<typeof useMonthlySummaryData>;
type DateSelection = ReturnType<typeof useMonthlyDateSelection>;
type RecordActions = ReturnType<typeof useMonthlyRecordActions>;
type Receipt = DateSelection["visibleReceipts"][number];

/** カテゴリ取得失敗と再試行操作を表示する。 */
export function MonthlyCategoryLoadError({ onRetry }: { onRetry: () => void }) {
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
export function MonthlyDeleteErrorAlert({
  error,
  onClose,
}: {
  error: string;
  onClose: () => void;
}) {
  return (
    <Alert severity="error" variant="outlined" onClose={onClose}>
      {error}
    </Alert>
  );
}

/** 日付別明細の見出しと月全体表示操作を表示する。 */
export function MonthlyDetailHeader({
  dateLabel,
  detailHeadingRef,
  onShowWholeMonth,
}: {
  dateLabel: string;
  detailHeadingRef: DateSelection["detailHeadingRef"];
  onShowWholeMonth: () => void;
}) {
  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      spacing={1}
      sx={{ alignItems: { xs: "stretch", sm: "center" }, justifyContent: "space-between" }}
    >
      <Typography component="h2" ref={detailHeadingRef} tabIndex={-1} variant="h6">
        {dateLabel}の明細
      </Typography>
      <Button
        onClick={onShowWholeMonth}
        sx={{
          alignSelf: { xs: "flex-start", sm: "auto" },
          minHeight: designTokens.size.buttonMinHeightSp,
        }}
        variant="outlined"
      >
        月全体を見る
      </Button>
    </Stack>
  );
}

/** 支出・収入一覧カードを表示する。 */
export function MonthlyEntryListCards({
  dateSelection,
  isSummaryLoading,
  onCopyReceipt,
  recordActions,
}: {
  dateSelection: DateSelection;
  isSummaryLoading: boolean;
  onCopyReceipt: (receipt: Receipt) => void;
  recordActions: RecordActions;
}) {
  const { selectedDate, visibleReceipts, visibleIncomes, dateLabel } = dateSelection;
  return (
    <>
      <ReceiptListCard
        count={visibleReceipts.length}
        emptyMessage={
          selectedDate ? "この日の支出はまだありません" : "この月の支出はまだありません"
        }
        isLoading={isSummaryLoading}
        listAriaLabel={dateLabel ? `${dateLabel}の支出一覧` : "月次サマリーの支出一覧"}
        onCopyReceipt={onCopyReceipt}
        onDeleteReceipt={recordActions.setDeletingReceipt}
        onEditReceipt={recordActions.setEditingReceipt}
        receipts={visibleReceipts}
        surface="flat"
      />

      <IncomeListCard
        count={visibleIncomes.length}
        emptyMessage={
          selectedDate ? "この日の収入はまだありません" : "この月の収入はまだありません"
        }
        incomes={visibleIncomes}
        isLoading={isSummaryLoading}
        listAriaLabel={dateLabel ? `${dateLabel}の収入一覧` : "月次サマリーの収入一覧"}
        onDeleteIncome={(income) =>
          recordActions.setDeletingReceipt(incomeItemToReceiptItem(income))
        }
        onEditIncome={(income) => recordActions.setEditingReceipt(incomeItemToReceiptItem(income))}
        surface="flat"
      />
    </>
  );
}

/** 月次レコードの編集・削除ダイアログを表示する。 */
export function MonthlyRecordDialogs({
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

/** 月次レコード保存成功を通知する。 */
export function MonthlySaveMessageSnackbar({ recordActions }: { recordActions: RecordActions }) {
  return (
    <Snackbar
      anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      autoHideDuration={3000}
      onClose={() => recordActions.setSaveMessage("")}
      open={recordActions.saveMessage.length > 0}
    >
      <Alert
        aria-live="polite"
        onClose={() => recordActions.setSaveMessage("")}
        role="status"
        severity="success"
      >
        {recordActions.saveMessage}
      </Alert>
    </Snackbar>
  );
}
