import { api } from "../../../../convex/_generated/api";
import { useMemo, useState } from "react";
import { useQueries } from "convex/react";
import type {
  ExpenseSearchReceipt,
  ExpenseSearchResult,
} from "../../../../lib/convex/expenseSearch/searchExpenses";
import {
  parseExpenseSearchFormState,
  toExpenseSearchQueryArgs,
  type ExpenseSearchFormState,
} from "../lib/searchParams";
import { mergeSearchPage } from "../lib/expenseSearchItems";

const PAGE_SIZE = 100;

type QueryArgsResult = ReturnType<typeof toExpenseSearchQueryArgs>;
type ValidQueryArgs = Extract<QueryArgsResult, { ok: true }>["args"];

/** 履歴検索のConvexクエリ引数を組み立てる。 */
function buildSearchQueryArgs(args: ValidQueryArgs, activeCursor: string | null) {
  return {
    paginationOpts: { numItems: PAGE_SIZE, cursor: activeCursor },
    ...(args.entryType !== undefined ? { entryType: args.entryType } : {}),
    ...(args.sortOrder !== undefined ? { sortOrder: args.sortOrder } : {}),
    ...(args.shopQuery !== undefined ? { shopQuery: args.shopQuery } : {}),
    ...(args.categoryId !== undefined ? { categoryId: args.categoryId } : {}),
    ...(args.minAmountYen !== undefined ? { minAmountYen: args.minAmountYen } : {}),
    ...(args.maxAmountYen !== undefined ? { maxAmountYen: args.maxAmountYen } : {}),
    ...(args.startDate !== undefined ? { startDate: args.startDate } : {}),
    ...(args.endDate !== undefined ? { endDate: args.endDate } : {}),
  };
}

/** 届いた検索ページを読み込み済み一覧へ反映してよいか判定する。 */
function shouldAcceptSearchResult({
  searchResult,
  loadedKey,
  appliedKey,
  activeCursor,
  hasLoadedPage,
  loadedCursor,
}: {
  searchResult: ExpenseSearchResult | undefined;
  loadedKey: string;
  appliedKey: string;
  activeCursor: string | null;
  hasLoadedPage: boolean;
  loadedCursor: string | null;
}) {
  if (searchResult === undefined || loadedKey !== appliedKey) {
    return false;
  }
  if (activeCursor === null) {
    return !hasLoadedPage;
  }
  return loadedCursor !== activeCursor && searchResult.continueCursor !== activeCursor;
}

/** 追加読み込み中も初回ページの比較情報を表示用結果へ残す。 */
function resolveDisplayResult({
  loadedKey,
  appliedKey,
  activeCursor,
  searchResult,
  lastSearchResult,
  initialSearchResult,
}: {
  loadedKey: string;
  appliedKey: string;
  activeCursor: string | null;
  searchResult: ExpenseSearchResult | undefined;
  lastSearchResult: ExpenseSearchResult | null;
  initialSearchResult: ExpenseSearchResult | null;
}): ExpenseSearchResult | null {
  const currentDisplayResult = searchResult ?? lastSearchResult;
  if (loadedKey !== appliedKey || currentDisplayResult === null) {
    return null;
  }
  if (activeCursor !== null && initialSearchResult !== null) {
    return {
      ...currentDisplayResult,
      comparison: initialSearchResult.comparison,
      comparisonTruncated: initialSearchResult.comparisonTruncated,
    };
  }
  return currentDisplayResult;
}

/** 追加ページの読み込み中かどうかを判定する。 */
function resolveIsLoadingMore({
  loadedKey,
  appliedKey,
  paginationCursor,
  loadedCursor,
  searchError,
}: {
  loadedKey: string;
  appliedKey: string;
  paginationCursor: string | null;
  loadedCursor: string | null;
  searchError: Error | null;
}) {
  return (
    loadedKey === appliedKey &&
    paginationCursor !== null &&
    paginationCursor !== loadedCursor &&
    searchError === null
  );
}

/** 履歴検索の問い合わせ・追加読み込み・結果再取得を管理する。 */
export function useExpenseSearchResults(applied: ExpenseSearchFormState, appliedKey: string) {
  const [loadedKey, setLoadedKey] = useState(appliedKey);
  const [paginationCursor, setPaginationCursor] = useState<string | null>(null);
  const [loadedCursor, setLoadedCursor] = useState<string | null>(null);
  const [hasLoadedPage, setHasLoadedPage] = useState(false);
  const [loadedItems, setLoadedItems] = useState<ExpenseSearchReceipt[]>([]);
  const [lastSearchResult, setLastSearchResult] = useState<ExpenseSearchResult | null>(null);
  const [initialSearchResult, setInitialSearchResult] = useState<ExpenseSearchResult | null>(null);
  const [searchRequestId, setSearchRequestId] = useState(0);
  const parsed = parseExpenseSearchFormState(applied);
  const queryArgs = toExpenseSearchQueryArgs(applied);
  const activeCursor = loadedKey === appliedKey ? paginationCursor : null;
  const searchQueryKey = `historySearch:${searchRequestId}`;
  const searchEntryType = queryArgs.ok ? queryArgs.args.entryType : undefined;
  const searchSortOrder = queryArgs.ok ? queryArgs.args.sortOrder : undefined;
  const searchShopQuery = queryArgs.ok ? queryArgs.args.shopQuery : undefined;
  const searchCategoryId = queryArgs.ok ? queryArgs.args.categoryId : undefined;
  const searchMinAmountYen = queryArgs.ok ? queryArgs.args.minAmountYen : undefined;
  const searchMaxAmountYen = queryArgs.ok ? queryArgs.args.maxAmountYen : undefined;
  const searchStartDate = queryArgs.ok ? queryArgs.args.startDate : undefined;
  const searchEndDate = queryArgs.ok ? queryArgs.args.endDate : undefined;
  const searchQueryArgs = useMemo(() => {
    if (!queryArgs.ok) {
      return null;
    }
    return buildSearchQueryArgs(queryArgs.args, activeCursor);
  }, [
    activeCursor,
    queryArgs.ok,
    searchCategoryId,
    searchEndDate,
    searchEntryType,
    searchMaxAmountYen,
    searchMinAmountYen,
    searchShopQuery,
    searchSortOrder,
    searchStartDate,
  ]);
  const searchQueries = useMemo(
    () =>
      searchQueryArgs === null
        ? {}
        : {
            [searchQueryKey]: {
              query: api.expenseSearch.searchExpenses,
              args: searchQueryArgs,
            },
          },
    [searchQueryArgs, searchQueryKey],
  );
  const searchQueryResults = useQueries(searchQueries);
  const searchQueryValue = searchQueryResults[searchQueryKey] as
    | ExpenseSearchResult
    | Error
    | undefined;
  const searchResult = searchQueryValue instanceof Error ? undefined : searchQueryValue;
  const searchError = searchQueryValue instanceof Error ? searchQueryValue : null;

  if (loadedKey !== appliedKey) {
    setLoadedKey(appliedKey);
    setPaginationCursor(null);
    setLoadedCursor(null);
    setHasLoadedPage(false);
    setLoadedItems([]);
    setLastSearchResult(null);
    setInitialSearchResult(null);
  }

  if (
    searchResult !== undefined &&
    shouldAcceptSearchResult({
      searchResult,
      loadedKey,
      appliedKey,
      activeCursor,
      hasLoadedPage,
      loadedCursor,
    })
  ) {
    setHasLoadedPage(true);
    setLoadedItems((current) =>
      activeCursor === null ? searchResult.page : mergeSearchPage(current, searchResult.page),
    );
    setLoadedCursor(activeCursor);
    setLastSearchResult(searchResult);
    if (activeCursor === null) {
      setInitialSearchResult(searchResult);
    }
  }

  const displayResult = resolveDisplayResult({
    loadedKey,
    appliedKey,
    activeCursor,
    searchResult,
    lastSearchResult,
    initialSearchResult,
  });
  const isLoadingMore = resolveIsLoadingMore({
    loadedKey,
    appliedKey,
    paginationCursor,
    loadedCursor,
    searchError,
  });
  const isAdditionalSearchError = searchError !== null && activeCursor !== null;

  return {
    loadedItems,
    displayResult,
    searchError,
    isLoadingMore,
    isAdditionalSearchError,
    parsedError: parsed.ok ? null : parsed.error,
    retrySearch: () => setSearchRequestId((current) => current + 1),
    loadMore: () => setPaginationCursor(displayResult?.continueCursor ?? null),
    // 編集・削除・一括操作の後に読み込み済み分を破棄して先頭ページから取り直す。
    // 追加読み込み後は初回ページしかsubscribeしていないため、マージでは更新できない。
    refreshResults: () => {
      setHasLoadedPage(false);
      setLoadedItems([]);
      setLoadedCursor(null);
      setPaginationCursor(null);
      setLastSearchResult(null);
      setInitialSearchResult(null);
      setSearchRequestId((current) => current + 1);
    },
  };
}
