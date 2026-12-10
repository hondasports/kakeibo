import { api } from "../../../../convex/_generated/api";
import { useMemo } from "react";
import { useQueries } from "convex/react";
import type { ExpenseSearchResult } from "../../../../lib/convex/expenseSearch/searchExpenses";
import {
  parseExpenseSearchFormState,
  toExpenseSearchQueryArgs,
  type ExpenseSearchFormState,
} from "../lib/searchParams";

const PAGE_SIZE = 100;

type QueryArgsResult = ReturnType<typeof toExpenseSearchQueryArgs>;
type ValidQueryArgs = Extract<QueryArgsResult, { ok: true }>["args"];

/** 履歴検索のConvexクエリ引数を組み立てる。各fieldはundefined可（定義時のみ出力へ含める）。 */
function buildSearchQueryArgs(args: Partial<ValidQueryArgs>, activeCursor: string | null) {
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

/** 履歴検索条件をConvex queryへ変換して購読する。 */
export function useExpenseSearchQuery({
  applied,
  activeCursor,
  searchRequestId,
}: {
  applied: ExpenseSearchFormState;
  activeCursor: string | null;
  searchRequestId: number;
}) {
  const parsed = parseExpenseSearchFormState(applied);
  const queryArgs = toExpenseSearchQueryArgs(applied);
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
    // queryArgs.args は render ごとに新しい object identity になるため、deps には内容を特定する
    // scalar を使い、ここで同じ内容の object を組み立て直す（buildSearchQueryArgs が読むのはこの 8 field のみ）。
    return buildSearchQueryArgs(
      {
        entryType: searchEntryType,
        sortOrder: searchSortOrder,
        shopQuery: searchShopQuery,
        categoryId: searchCategoryId,
        minAmountYen: searchMinAmountYen,
        maxAmountYen: searchMaxAmountYen,
        startDate: searchStartDate,
        endDate: searchEndDate,
      },
      activeCursor,
    );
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
  return {
    searchResult: searchQueryValue instanceof Error ? undefined : searchQueryValue,
    searchError: searchQueryValue instanceof Error ? searchQueryValue : null,
    parsedError: parsed.ok ? null : parsed.error,
  };
}
