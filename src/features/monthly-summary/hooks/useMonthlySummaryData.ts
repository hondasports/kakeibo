import { api } from "../../../../convex/_generated/api";
import { useQuery, useQuery_experimental } from "convex/react";

/** 月次サマリー・グループ予算・カテゴリを取得する。 */
export function useMonthlySummaryData(month: string) {
  const monthlySummary = useQuery(api.receipts.summaries.getMonthSummaryWithCategories, { month });
  const myGroup = useQuery(api.groups.queries.getMyGroup);
  const categoriesResult = useQuery_experimental({
    query: api.categories.queries.listActive,
    args: {},
  });
  const categories =
    categoriesResult.status === "success" && Array.isArray(categoriesResult.data)
      ? categoriesResult.data
      : [];
  const isSummaryLoading = monthlySummary === undefined;
  const summary = monthlySummary ?? {
    byCategory: [],
    count: 0,
    incomeCount: 0,
    incomes: [],
    netAmountYen: 0,
    receipts: [],
    totalAmountYen: 0,
    totalIncomeYen: 0,
  };

  return { monthlySummary, myGroup, categoriesResult, categories, isSummaryLoading, summary };
}
