import { useRef, useState } from "react";
import type { PageResult } from "../types";

type SearchArgs<TType extends string> = {
  queryType: TType;
  query: string;
  paginationOpts: { numItems: number; cursor: string | null };
};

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
    nav?: { push?: string | null; pop?: boolean },
    params?: { queryType: TType; query: string },
  ) => {
    // ページ送り・リトライは確定した検索条件を使う（入力中のドラフトは混ぜない）。
    const effectiveParams =
      params ??
      (appliedParams.current ? { ...appliedParams.current } : { queryType, query: query.trim() });
    lastRequest.current = { cursor: nextCursor, nav, ...effectiveParams };
    setIsLoading(true);
    setError(false);
    try {
      const response = await search({
        queryType: effectiveParams.queryType,
        query: effectiveParams.query,
        paginationOpts: { numItems: 20, cursor: nextCursor },
      });
      setResult(response);
      setCursor(nextCursor);
      appliedParams.current = effectiveParams;
      if (nav?.pop) setCursorHistory((history) => history.slice(0, -1));
      else if (nav && "push" in nav) setCursorHistory((history) => [...history, nav.push ?? null]);
      // 新規検索の成功時に履歴をリセットする（失敗時に巻き戻さないよう要求前ではなく成功時に行う）
      else setCursorHistory([]);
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
