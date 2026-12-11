import { useRef, useState } from "react";
import type { PageResult } from "../types";

type SearchArgs<TType extends string> = {
  queryType: TType;
  query: string;
  paginationOpts: { numItems: number; cursor: string | null };
};

type SearchParams<TType extends string> = {
  queryType: TType;
  query: string;
};

type SearchNavigation = { push?: string | null; pop?: boolean };

export const SEARCH_PAGE_SIZE = 20;

/** 今回実行する検索条件を決める。 */
function resolveEffectiveSearchParams<TType extends string>({
  params,
  appliedParams,
  queryType,
  query,
}: {
  params?: SearchParams<TType>;
  appliedParams: SearchParams<TType> | null;
  queryType: TType;
  query: string;
}): SearchParams<TType> {
  return params ?? (appliedParams ? { ...appliedParams } : { queryType, query: query.trim() });
}

/** 検索条件とカーソルから検索API引数を組み立てる。 */
function buildSearchArgs<TType extends string>(
  params: SearchParams<TType>,
  cursor: string | null,
): SearchArgs<TType> {
  return {
    queryType: params.queryType,
    query: params.query,
    paginationOpts: { numItems: SEARCH_PAGE_SIZE, cursor },
  };
}

/** ページ移動の結果に応じてカーソル履歴を更新する。 */
function updateCursorHistory(
  history: (string | null)[],
  nav?: SearchNavigation,
): (string | null)[] {
  if (nav?.pop) return history.slice(0, -1);
  if (nav && "push" in nav) return [...history, nav.push ?? null];
  return [];
}

/** システム管理検索のページング・再試行状態を管理する。 */
export function useSystemAdminPagedSearch<TItem, TType extends string>({
  initialQueryType,
  search,
}: {
  initialQueryType: TType;
  search: (args: SearchArgs<TType>) => Promise<PageResult<TItem>>;
}) {
  const [query, setQuery] = useState("");
  const [queryType, setQueryType] = useState<TType>(initialQueryType);
  const [result, setResult] = useState<PageResult<TItem> | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [cursorHistory, setCursorHistory] = useState<(string | null)[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(false);
  const lastRequest = useRef<{
    cursor: string | null;
    nav?: { push?: string | null; pop?: boolean };
    queryType: TType;
    query: string;
  } | null>(null);
  // 表示中の結果を作った検索条件。失敗した検索では更新しない（再試行とページ送りを分けるため）。
  const appliedParams = useRef<{ queryType: TType; query: string } | null>(null);

  const runSearch = async (
    nextCursor: string | null,
    nav?: SearchNavigation,
    params?: SearchParams<TType>,
  ) => {
    // ページ送り・リトライは確定した検索条件を使う（入力中のドラフトは混ぜない）。
    const effectiveParams = resolveEffectiveSearchParams({
      params,
      appliedParams: appliedParams.current,
      queryType,
      query,
    });
    lastRequest.current = { cursor: nextCursor, nav, ...effectiveParams };
    setIsLoading(true);
    setError(false);
    try {
      const response = await search(buildSearchArgs(effectiveParams, nextCursor));
      setResult(response);
      setCursor(nextCursor);
      appliedParams.current = effectiveParams;
      // 新規検索の成功時に履歴をリセットする（失敗時に巻き戻さないよう要求前ではなく成功時に行う）
      setCursorHistory((history) => updateCursorHistory(history, nav));
    } catch {
      setError(true);
    } finally {
      setIsLoading(false);
    }
  };

  const startNewSearch = () => {
    void runSearch(null, undefined, { queryType, query: query.trim() });
  };
  const goToPrevPage = () => {
    void runSearch(cursorHistory[cursorHistory.length - 1] ?? null, { pop: true });
  };
  const retryFailedRequest = () => {
    void runSearch(
      lastRequest.current?.cursor ?? cursor,
      lastRequest.current?.nav,
      lastRequest.current
        ? { queryType: lastRequest.current.queryType, query: lastRequest.current.query }
        : undefined,
    );
  };

  return {
    cursor,
    cursorHistory,
    error,
    goToPrevPage,
    isLoading,
    query,
    queryType,
    result,
    retryFailedRequest,
    runSearch,
    setQuery,
    setQueryType,
    startNewSearch,
  };
}
