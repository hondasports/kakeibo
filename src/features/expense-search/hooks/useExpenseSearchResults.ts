import { useState } from "react";
import type {
  ExpenseSearchReceipt,
  ExpenseSearchResult,
} from "../../../../lib/convex/expenseSearch/searchExpenses";
import type { ExpenseSearchFormState } from "../lib/searchParams";
import { mergeSearchPage } from "../lib/expenseSearchItems";
import { useExpenseSearchQuery } from "./useExpenseSearchQuery";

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
  const activeCursor = loadedKey === appliedKey ? paginationCursor : null;
  const { searchResult, searchError, parsedError } = useExpenseSearchQuery({
    applied,
    activeCursor,
    searchRequestId,
  });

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
    parsedError,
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
