import {
  buildHistoryComparison,
  buildHistoryTrend,
  calculatePreviousHistoryPeriod,
  summarizeHistoryGroups,
} from "../../domain/expenseSearch/analytics";
import {
  DEFAULT_HISTORY_SORT_ORDER,
  filterHistoryGroups,
  groupHistoryEntries,
  paginateHistoryGroups,
  parseExpenseSearchFilters,
  UNCATEGORIZED_CATEGORY_ID,
  type ExpenseSearchFilters,
  type HistoryEntryType,
  type HistorySortOrder,
  type SearchableHistoryGroup,
} from "../../domain/expenseSearch/filter";
import {
  collectCategoryIds,
  emptySearchResult,
  ExpenseSearchDomainError,
  mapHistoryGroupToItems,
  type ExpenseSearchResult,
} from "../../domain/expenseSearch/searchResult";
import type { CategoryInfoMap } from "../../domain/receipt/summaryEntries";
import type { IncomeListEntry, SpendingEntry } from "../../domain/receipt/spendingEntry";

export type SearchHistoryFetchOrder = "asc" | "desc";

export type SearchHistorySource = {
  entries: SpendingEntry[];
  incomes: IncomeListEntry[];
  truncated: boolean;
};

export type ExpenseSearchStore = {
  getCategoryGroupId: (categoryId: string) => Promise<string | undefined>;
  loadHistoryEntries: (
    groupId: string,
    startDate: string | undefined,
    endDate: string | undefined,
    order?: SearchHistoryFetchOrder,
    maxRecords?: number,
  ) => Promise<SearchHistorySource>;
  buildCategoryInfoMap: (groupId: string, categoryIds: string[]) => Promise<CategoryInfoMap>;
};

type SearchExpensesInput = {
  entryType?: HistoryEntryType;
  sortOrder?: HistorySortOrder;
  shopQuery?: string;
  categoryId?: string;
  minAmountYen?: number;
  maxAmountYen?: number;
  startDate?: string;
  endDate?: string;
  paginationOpts: { numItems: number; cursor: string | null };
};

async function loadMatchingHistory(
  store: ExpenseSearchStore,
  groupId: string,
  filters: ExpenseSearchFilters,
  order: SearchHistoryFetchOrder,
) {
  const { entries, incomes, truncated } = await store.loadHistoryEntries(
    groupId,
    filters.startDate,
    filters.endDate,
    order,
  );
  return { groups: filterHistoryGroups(groupHistoryEntries(entries, incomes), filters), truncated };
}

async function loadCurrentHistory(
  store: ExpenseSearchStore,
  groupId: string,
  filters: ExpenseSearchFilters,
) {
  const order = filters.sortOrder === "dateAsc" ? "asc" : "desc";
  const listing = await loadMatchingHistory(store, groupId, filters, order);
  // 古い順の一覧が打ち切られた場合も、集計は他の並び順と同じく新しい側を対象にする。
  const aggregateGroups =
    order === "asc" && listing.truncated
      ? (await loadMatchingHistory(store, groupId, filters, "desc")).groups
      : listing.groups;
  return { ...listing, aggregateGroups };
}

async function loadPreviousHistory(
  store: ExpenseSearchStore,
  groupId: string,
  filters: ExpenseSearchFilters,
  cursor: string | null,
) {
  // 追加ページでは初回の比較結果を画面が保持するため、前期間を読み直さない。
  if (cursor !== null || filters.startDate === undefined || filters.endDate === undefined) {
    return null;
  }
  const period = calculatePreviousHistoryPeriod(filters.startDate, filters.endDate);
  if (period === null) return null;
  const previous = await loadMatchingHistory(store, groupId, { ...filters, ...period }, "desc");
  return {
    ...previous,
    period,
    currentStartDate: filters.startDate,
    currentEndDate: filters.endDate,
  };
}

function buildSearchPage(
  groups: SearchableHistoryGroup[],
  paginationOpts: SearchExpensesInput["paginationOpts"],
  categoryInfoMap: CategoryInfoMap,
  sortOrder: HistorySortOrder = DEFAULT_HISTORY_SORT_ORDER,
) {
  const paged = paginateHistoryGroups(groups, paginationOpts, sortOrder);
  const page = paged.page.flatMap((group) => mapHistoryGroupToItems(group, categoryInfoMap));
  return { page, continueCursor: paged.continueCursor, isDone: paged.isDone };
}

export async function searchExpenses(
  store: ExpenseSearchStore,
  groupId: string,
  args: SearchExpensesInput,
): Promise<ExpenseSearchResult> {
  const parsed = parseExpenseSearchFilters(args);
  if (!parsed.ok) {
    throw new ExpenseSearchDomainError(parsed.error);
  }

  const { filters } = parsed;
  if (filters.categoryId !== undefined && filters.categoryId !== UNCATEGORIZED_CATEGORY_ID) {
    const categoryGroupId = await store.getCategoryGroupId(filters.categoryId);
    if (categoryGroupId !== groupId) {
      return emptySearchResult();
    }
  }

  const { groups, aggregateGroups, truncated } = await loadCurrentHistory(store, groupId, filters);
  const previous = await loadPreviousHistory(store, groupId, filters, args.paginationOpts.cursor);
  const categoryIds = Array.from(
    new Set([
      ...collectCategoryIds(groups),
      ...collectCategoryIds(aggregateGroups),
      ...collectCategoryIds(previous?.groups ?? []),
    ]),
  );
  const categoryInfoMap = await store.buildCategoryInfoMap(groupId, categoryIds);
  const aggregate = summarizeHistoryGroups(aggregateGroups, categoryInfoMap);
  const page = buildSearchPage(groups, args.paginationOpts, categoryInfoMap, filters.sortOrder);
  const comparison =
    previous === null
      ? null
      : buildHistoryComparison({
          current: aggregate,
          currentStartDate: previous.currentStartDate,
          currentEndDate: previous.currentEndDate,
          previous: summarizeHistoryGroups(previous.groups, categoryInfoMap),
          previousPeriod: previous.period,
        });

  return {
    ...page,
    truncated,
    comparisonTruncated: previous?.truncated ?? false,
    matchedGroupCount: aggregateGroups.length,
    totalCount: aggregate.count,
    expenseCount: aggregate.expenseCount,
    incomeCount: aggregate.incomeCount,
    totalExpenseYen: aggregate.totalExpenseYen,
    totalIncomeYen: aggregate.totalIncomeYen,
    netAmountYen: aggregate.netAmountYen,
    byCategory: aggregate.byCategory,
    trend: buildHistoryTrend(aggregateGroups, filters),
    comparison,
  };
}
