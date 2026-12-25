import { useMemo } from "react";
import { Alert, Button, Stack, Typography } from "@mui/material";
import type { ExpenseSearchResult } from "../../../../lib/convex/expenseSearch/searchExpenses";
import type { HistoryEntryType } from "../../../../lib/domain/expenseSearch/filter";
import type { CategoryPreview } from "../../summary-shared/components/ReceiptRow";
import { IncomeListCard } from "../../summary-shared/components/IncomeListCard";
import { ReceiptListCard } from "../../summary-shared/components/ReceiptListCard";
import type { useSpendingBulkSelection } from "../../summary-shared/hooks/useSpendingBulkSelection";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import {
  groupReceiptItems,
  incomeItemToReceiptItem,
  type IncomeItem,
  type ReceiptItem,
} from "../../summary-shared/types/types";

type SpendingBulkSelection = ReturnType<typeof useSpendingBulkSelection>;

/** 支出一覧の件数表示を読み込み状態に合わせて作る。 */
function getExpenseListHeading(
  displayResult: ExpenseSearchResult,
  displayedExpenseGroupCount: number,
): string {
  if (displayResult.truncated) {
    return `支出一覧（集計対象の一部 ${displayResult.expenseCount}件中 ${displayedExpenseGroupCount}件を表示）`;
  }
  if (!displayResult.isDone) {
    return `支出一覧（${displayResult.expenseCount}件中 ${displayedExpenseGroupCount}件を表示）`;
  }
  return `支出一覧（${displayedExpenseGroupCount}件）`;
}

/** 条件に合う履歴がないときの案内だけを表示する。 */
function EmptyHistoryState({
  hasFilters,
  onClearAll,
}: {
  hasFilters: boolean;
  onClearAll: () => void;
}) {
  return (
    <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        条件に合う履歴はありません
      </Typography>
      {hasFilters ? (
        <Button
          onClick={onClearAll}
          sx={{ minHeight: designTokens.size.buttonMinHeightSp, ...focusVisibleOutlineSx }}
          variant="outlined"
        >
          条件をすべてクリア
        </Button>
      ) : null}
    </Stack>
  );
}

type ExpenseResultsListProps = {
  expenseItems: ReceiptItem[];
  heading: string;
  selection: SpendingBulkSelection;
  previewCategory: CategoryPreview | null;
  saving: boolean;
  weekSummaryPath: (date: string) => string;
  onCopyReceipt: (receipt: ReceiptItem) => void;
  onDeleteReceipt: (receipt: ReceiptItem) => void;
  onEditReceipt: (receipt: ReceiptItem) => void;
  onBulkChangeCategory: () => void;
  onBulkDelete: () => void;
};

/** 支出の検索結果一覧だけを表示する。 */
function ExpenseResultsList({
  expenseItems,
  heading,
  selection,
  previewCategory,
  saving,
  weekSummaryPath,
  onCopyReceipt,
  onDeleteReceipt,
  onEditReceipt,
  onBulkChangeCategory,
  onBulkDelete,
}: ExpenseResultsListProps) {
  return (
    <ReceiptListCard
      count={expenseItems.length}
      dateFormat="yearMonthDay"
      emptyMessage="条件に合う支出はありません"
      heading={heading}
      isLoading={false}
      listAriaLabel="支出の検索結果"
      maxVisibleGroups={Number.POSITIVE_INFINITY}
      onCopyReceipt={onCopyReceipt}
      preserveOrder
      receipts={expenseItems}
      onDeleteReceipt={onDeleteReceipt}
      onEditReceipt={onEditReceipt}
      isSelected={selection.isSelected}
      limitMessage={selection.limitMessage}
      previewCategory={previewCategory}
      saving={saving}
      selectedCount={selection.selectedCount}
      selectionEnabled
      onBulkChangeCategory={onBulkChangeCategory}
      onBulkDelete={onBulkDelete}
      onClearSelection={selection.clearSelection}
      onDeselectVisible={selection.deselectVisible}
      onSelectVisible={selection.selectVisible}
      onToggleSelection={saving ? undefined : selection.toggleReceipt}
      surface="flat"
      weekSummaryPath={weekSummaryPath}
    />
  );
}

/** 収入の検索結果一覧だけを表示する。 */
function IncomeResultsList({
  incomeItems,
  weekSummaryPath,
  onDeleteIncome,
  onEditIncome,
}: {
  incomeItems: IncomeItem[];
  weekSummaryPath: (date: string) => string;
  onDeleteIncome: (income: IncomeItem) => void;
  onEditIncome: (income: IncomeItem) => void;
}) {
  return (
    <IncomeListCard
      count={incomeItems.length}
      dateFormat="yearMonthDay"
      emptyMessage="条件に合う収入はありません"
      incomes={incomeItems}
      isLoading={false}
      listAriaLabel="収入の検索結果"
      preserveOrder
      onDeleteIncome={onDeleteIncome}
      onEditIncome={onEditIncome}
      surface="flat"
      weekSummaryPath={weekSummaryPath}
    />
  );
}

/** 追加読み込みの状態と操作だけを表示する。 */
function LoadMoreControl({
  isLoadingMore,
  onLoadMore,
}: {
  isLoadingMore: boolean;
  onLoadMore: () => void;
}) {
  return (
    <>
      {isLoadingMore ? (
        <Alert severity="info" variant="outlined">
          追加の履歴を読み込み中…
        </Alert>
      ) : null}
      <Button
        disabled={isLoadingMore}
        onClick={onLoadMore}
        sx={{
          alignSelf: "center",
          minHeight: designTokens.size.buttonMinHeightSp,
          ...focusVisibleOutlineSx,
        }}
        variant="outlined"
      >
        {isLoadingMore ? "読み込み中…" : "さらに読み込む"}
      </Button>
    </>
  );
}

type ExpenseSearchHistoryListsProps = {
  appliedEntryType: HistoryEntryType;
  canLoadMore: boolean;
  deleteError: string;
  displayResult: ExpenseSearchResult;
  expenseItems: ReceiptItem[];
  hasFilters: boolean;
  incomeItems: IncomeItem[];
  isLoadingMore: boolean;
  previewCategory: CategoryPreview | null;
  saving: boolean;
  selection: SpendingBulkSelection;
  weekSummaryPath: (date: string) => string;
  onBulkChangeCategory: () => void;
  onBulkDelete: () => void;
  onClearAll: () => void;
  onClearDeleteError: () => void;
  onCopyReceipt: (receipt: ReceiptItem) => void;
  onDeleteReceipt: (receipt: ReceiptItem) => void;
  onEditReceipt: (receipt: ReceiptItem) => void;
  onLoadMore: () => void;
};

/** 支出・収入の検索結果一覧と追加読み込みを表示する。 */
export function ExpenseSearchHistoryLists({
  appliedEntryType,
  canLoadMore,
  deleteError,
  displayResult,
  expenseItems,
  hasFilters,
  incomeItems,
  isLoadingMore,
  previewCategory,
  saving,
  selection,
  weekSummaryPath,
  onBulkChangeCategory,
  onBulkDelete,
  onClearAll,
  onClearDeleteError,
  onCopyReceipt,
  onDeleteReceipt,
  onEditReceipt,
  onLoadMore,
}: ExpenseSearchHistoryListsProps) {
  // expenseCountはレシート単位の件数なので、表示側も明細ではなくレシートの件数で合わせる
  const displayedExpenseGroupCount = useMemo(
    () => groupReceiptItems(expenseItems).length,
    [expenseItems],
  );

  if (expenseItems.length === 0 && incomeItems.length === 0) {
    return <EmptyHistoryState hasFilters={hasFilters} onClearAll={onClearAll} />;
  }

  return (
    <>
      {deleteError ? (
        <Alert
          severity="error"
          slotProps={{
            closeButton: {
              sx: {
                height: designTokens.size.buttonMinHeightSp,
                width: designTokens.size.buttonMinHeightSp,
                ...focusVisibleOutlineSx,
              },
            },
          }}
          variant="outlined"
          onClose={onClearDeleteError}
        >
          {deleteError}
        </Alert>
      ) : null}
      {appliedEntryType !== "income" && expenseItems.length > 0 ? (
        <ExpenseResultsList
          expenseItems={expenseItems}
          heading={getExpenseListHeading(displayResult, displayedExpenseGroupCount)}
          selection={selection}
          previewCategory={previewCategory}
          saving={saving}
          weekSummaryPath={weekSummaryPath}
          onCopyReceipt={onCopyReceipt}
          onDeleteReceipt={onDeleteReceipt}
          onEditReceipt={onEditReceipt}
          onBulkChangeCategory={onBulkChangeCategory}
          onBulkDelete={onBulkDelete}
        />
      ) : null}
      {appliedEntryType !== "expense" && incomeItems.length > 0 ? (
        <IncomeResultsList
          incomeItems={incomeItems}
          weekSummaryPath={weekSummaryPath}
          onDeleteIncome={(income) => onDeleteReceipt(incomeItemToReceiptItem(income))}
          onEditIncome={(income) => onEditReceipt(incomeItemToReceiptItem(income))}
        />
      ) : null}
      {canLoadMore ? (
        <LoadMoreControl isLoadingMore={isLoadingMore} onLoadMore={onLoadMore} />
      ) : null}
    </>
  );
}
