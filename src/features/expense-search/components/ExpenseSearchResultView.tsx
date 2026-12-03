import type { ExpenseSearchResult } from "../../../../lib/convex/expenseSearch/searchExpenses";
import type { ReceiptItem } from "../../summary-shared/types/types";
import type { ExpenseSearchFormState } from "../lib/searchParams";
import type { useExpenseSearchBulkOperations } from "../hooks/useExpenseSearchBulkOperations";
import type { useExpenseSearchRecordOperations } from "../hooks/useExpenseSearchRecordOperations";
import type { useExpenseSearchResultItems } from "../hooks/useExpenseSearchResultItems";
import { ExpenseSearchHistoryLists } from "./ExpenseSearchHistoryLists";
import { ExpenseSearchOverview } from "./ExpenseSearchOverview";
import { ExpenseSearchResultWarnings } from "./ExpenseSearchResultWarnings";

type BulkOperations = ReturnType<typeof useExpenseSearchBulkOperations>;
type RecordOperations = ReturnType<typeof useExpenseSearchRecordOperations>;
type ResultItems = ReturnType<typeof useExpenseSearchResultItems>;

type ExpenseSearchResultViewProps = {
  applied: ExpenseSearchFormState;
  bulkOperations: BulkOperations;
  canLoadMore: boolean;
  displayResult: ExpenseSearchResult;
  hasFilters: boolean;
  isAdditionalSearchError: boolean;
  isLoadingMore: boolean;
  periodLabel: string;
  recordOperations: RecordOperations;
  resultItems: ResultItems;
  searchError: Error | null;
  visibleDeleteError: string;
  weekSummaryPath: (date: string) => string;
  onCategorySelect: (categoryId: string) => void;
  onChartRangeSelect: (startDate: string, endDate: string) => void;
  onClearAll: () => void;
  onCopyReceipt: (receipt: ReceiptItem) => void;
  onLoadMore: () => void;
  retrySearch: () => void;
};

/** 検索結果の警告・集計・履歴一覧を表示順に組み立てる。 */
export function ExpenseSearchResultView({
  applied,
  bulkOperations,
  canLoadMore,
  displayResult,
  hasFilters,
  isAdditionalSearchError,
  isLoadingMore,
  periodLabel,
  recordOperations,
  resultItems,
  searchError,
  visibleDeleteError,
  weekSummaryPath,
  onCategorySelect,
  onChartRangeSelect,
  onClearAll,
  onCopyReceipt,
  onLoadMore,
  retrySearch,
}: ExpenseSearchResultViewProps) {
  return (
    <>
      <ExpenseSearchResultWarnings
        displayResult={displayResult}
        searchError={searchError}
        isAdditionalSearchError={isAdditionalSearchError}
        retrySearch={retrySearch}
        sortOrder={applied.sortOrder}
      />
      <ExpenseSearchOverview
        displayResult={displayResult}
        periodLabel={periodLabel}
        onChartRangeSelect={onChartRangeSelect}
        onCategorySelect={onCategorySelect}
      />
      <ExpenseSearchHistoryLists
        appliedEntryType={applied.entryType}
        canLoadMore={canLoadMore}
        deleteError={visibleDeleteError}
        displayResult={displayResult}
        expenseItems={resultItems.expenseItems}
        hasFilters={hasFilters}
        incomeItems={resultItems.incomeItems}
        isLoadingMore={isLoadingMore}
        previewCategory={bulkOperations.previewCategory}
        saving={bulkOperations.bulkSaving}
        selection={bulkOperations.selection}
        weekSummaryPath={weekSummaryPath}
        onBulkChangeCategory={bulkOperations.openBulkCategory}
        onBulkDelete={bulkOperations.openBulkDelete}
        onClearAll={onClearAll}
        onClearDeleteError={recordOperations.clearDeleteError}
        onCopyReceipt={onCopyReceipt}
        onDeleteReceipt={recordOperations.startDelete}
        onEditReceipt={recordOperations.startEdit}
        onLoadMore={onLoadMore}
      />
    </>
  );
}
