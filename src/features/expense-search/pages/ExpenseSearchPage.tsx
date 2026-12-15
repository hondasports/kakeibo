import { api } from "../../../../convex/_generated/api";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "convex/react";
import { Box, Stack, Typography } from "@mui/material";
import { HistoryNavigation } from "../../app-shell";
import { receiptItemToEntryPrefill } from "../../summary-shared/lib/receiptToEntryPrefill";
import { focusVisibleOutlineStyle } from "../../ui";
import { AppliedSearchFilters } from "../components/AppliedSearchFilters";
import { ExpenseSearchFilters } from "../components/ExpenseSearchFilters";
import { SavedExpenseSearches } from "../components/SavedExpenseSearches";
import { ExpenseSearchPageDialogs } from "../components/ExpenseSearchPageDialogs";
import { ExpenseSearchResultGate } from "../components/ExpenseSearchResultGate";
import { ExpenseSearchResultView } from "../components/ExpenseSearchResultView";
import { ExpenseSearchThemeProvider } from "../components/ExpenseSearchThemeProvider";
import { useExpenseSearchBulkOperations } from "../hooks/useExpenseSearchBulkOperations";
import { useExpenseSearchCategories } from "../hooks/useExpenseSearchCategories";
import { useExpenseSearchFormController } from "../hooks/useExpenseSearchFormController";
import { useExpenseSearchNavigation } from "../hooks/useExpenseSearchNavigation";
import { useExpenseSearchRecordOperations } from "../hooks/useExpenseSearchRecordOperations";
import { useExpenseSearchResultItems } from "../hooks/useExpenseSearchResultItems";
import { useExpenseSearchResults } from "../hooks/useExpenseSearchResults";
import { formatSearchPeriodLabel, hasAnyFilter } from "../lib/expenseSearchPageModel";

/** 履歴検索画面の各部品と画面固有の操作を組み立てる。 */
export function ExpenseSearchPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const userProfile = useQuery(api.users.queries.getUserProfile);
  const form = useExpenseSearchFormController();
  const searchResults = useExpenseSearchResults(form.applied, form.appliedKey);
  const { categories, categoryLabel } = useExpenseSearchCategories(form.applied.categoryId);
  const resultItems = useExpenseSearchResultItems(searchResults.loadedItems);
  const navigation = useExpenseSearchNavigation(form.applied, userProfile?.weeklyStartDay);
  const recordOperations = useExpenseSearchRecordOperations(searchResults.refreshResults);
  const bulkOperations = useExpenseSearchBulkOperations({
    expenseItems: resultItems.expenseItems,
    selectionKey: form.appliedKey,
    refreshResults: searchResults.refreshResults,
    setSaveMessage: recordOperations.setSaveMessage,
    setOperationError: recordOperations.setDeleteError,
  });

  const currentSearchPath = `${location.pathname}${location.search}`;
  const visibleDeleteError =
    recordOperations.deletingReceipt === null ? recordOperations.deleteError : "";

  return (
    <ExpenseSearchThemeProvider>
      <Box
        className="app-main expense-search-page"
        sx={{
          "& button:focus-visible, & a:focus-visible, & input:focus-visible, & select:focus-visible, & textarea:focus-visible, & [role='button']:focus-visible":
            focusVisibleOutlineStyle,
        }}
      >
        <Stack spacing={{ xs: 2.5, md: 3 }}>
          <HistoryNavigation
            monthlyPath={navigation.monthlyPath}
            searchPath={currentSearchPath}
            weeklyPath={navigation.weeklyPath}
          />
          <Typography component="h1" variant="h4">
            履歴検索
          </Typography>
          <ExpenseSearchFilters
            categories={categories}
            errors={form.draftValidation.fieldErrors}
            hasUnappliedChanges={form.hasUnappliedChanges}
            state={form.draft}
            weekStartDay={userProfile?.weeklyStartDay}
            onChange={form.handleFilterChange}
            onClear={form.handleClearAll}
            onSubmit={form.handleSubmit}
          />
          <AppliedSearchFilters
            categoryLabel={categoryLabel}
            state={form.applied}
            onChange={form.handleApply}
          />
          <SavedExpenseSearches
            applied={form.applied}
            isValid={form.appliedValidation.ok}
            onApply={(query) => form.handleApplySavedQuery(query, searchResults.refreshResults)}
          />

          <ExpenseSearchResultGate
            appliedValidation={form.appliedValidation}
            displayResult={searchResults.displayResult}
            searchError={searchResults.searchError}
            retrySearch={searchResults.retrySearch}
          >
            {searchResults.displayResult !== null ? (
              <ExpenseSearchResultView
                applied={form.applied}
                bulkOperations={bulkOperations}
                canLoadMore={
                  !searchResults.displayResult.isDone && searchResults.searchError === null
                }
                displayResult={searchResults.displayResult}
                hasFilters={hasAnyFilter(form.applied)}
                isAdditionalSearchError={searchResults.isAdditionalSearchError}
                isLoadingMore={searchResults.isLoadingMore}
                periodLabel={formatSearchPeriodLabel(form.applied)}
                recordOperations={recordOperations}
                resultItems={resultItems}
                searchError={searchResults.searchError}
                visibleDeleteError={visibleDeleteError}
                weekSummaryPath={navigation.weekSummaryPath}
                onCategorySelect={form.handleCategorySelect}
                onChartRangeSelect={form.handleChartRangeSelect}
                onClearAll={form.handleClearAll}
                onCopyReceipt={(receipt) =>
                  navigate("/weeks/current/input", {
                    state: { prefill: receiptItemToEntryPrefill(receipt) },
                  })
                }
                onLoadMore={searchResults.loadMore}
                retrySearch={searchResults.retrySearch}
              />
            ) : null}
          </ExpenseSearchResultGate>

          <ExpenseSearchPageDialogs
            bulkCategoryOpen={bulkOperations.bulkCategoryOpen}
            bulkDeleteOpen={bulkOperations.bulkDeleteOpen}
            bulkSaving={bulkOperations.bulkSaving}
            categories={categories}
            deleteError={recordOperations.deleteError}
            deleteSaving={recordOperations.deleteSaving}
            deletingReceipt={recordOperations.deletingReceipt}
            editingReceipt={recordOperations.editingReceipt}
            saveMessage={recordOperations.saveMessage}
            selectedCount={bulkOperations.selection.selectedCount}
            selectedReceipts={bulkOperations.selection.selectedReceipts}
            onBulkCategoryCancel={bulkOperations.cancelBulkCategory}
            onBulkCategoryConfirm={(categoryId) => void bulkOperations.changeCategory(categoryId)}
            onBulkDeleteCancel={bulkOperations.cancelBulkDelete}
            onBulkDeleteConfirm={() => void bulkOperations.deleteSelected()}
            onDeleteCancel={recordOperations.cancelDelete}
            onDeleteConfirm={() => void recordOperations.confirmDelete()}
            onEditClose={recordOperations.closeEdit}
            onEditSaved={recordOperations.markEditSaved}
            onPreviewCategory={bulkOperations.setPreviewCategory}
            onSaveMessageClose={() => recordOperations.setSaveMessage("")}
          />
        </Stack>
      </Box>
    </ExpenseSearchThemeProvider>
  );
}
