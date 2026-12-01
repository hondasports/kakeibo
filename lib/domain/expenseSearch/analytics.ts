import { addDays } from "../common/date";
import type { CategorySummary } from "../receipt/summary";
import type { SearchableHistoryGroup } from "./filter";
import { inclusiveDayCount, type HistoryDateRange } from "./trendRange";

export {
  buildHistoryTrend,
  HISTORY_TREND_GRANULARITIES,
  type HistoryTrendPoint,
} from "./historyTrend";

type HistoryCategoryInfo = {
  name: string;
  color: string;
};

export const HISTORY_OTHER_CATEGORY_ID = "__other__";

export type HistoryAggregate = {
  count: number;
  expenseCount: number;
  incomeCount: number;
  totalExpenseYen: number;
  totalIncomeYen: number;
  netAmountYen: number;
  byCategory: CategorySummary[];
};

type HistoryCategoryChange = {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  currentAmountYen: number;
  previousAmountYen: number;
  diffAmountYen: number;
  diffRatePercent: number | null;
};

export type HistoryComparison = {
  currentStartDate: string;
  currentEndDate: string;
  previousStartDate: string;
  previousEndDate: string;
  current: HistoryAggregate;
  previous: HistoryAggregate;
  diffExpenseYen: number;
  diffIncomeYen: number;
  diffNetYen: number;
  categoryChanges: HistoryCategoryChange[];
  hasPreviousData: boolean;
};

export function buildHistoryCategoryBreakdown(
  categories: CategorySummary[],
  limit = 5,
): CategorySummary[] {
  const topCategories = categories.slice(0, Math.max(0, limit));
  const remainingCategories = categories.slice(Math.max(0, limit));
  if (remainingCategories.length === 0) {
    return topCategories;
  }

  return [
    ...topCategories,
    {
      categoryId: HISTORY_OTHER_CATEGORY_ID,
      categoryName: "その他",
      categoryColor: "#9E9E9E",
      totalAmountYen: remainingCategories.reduce(
        (total, category) => total + category.totalAmountYen,
        0,
      ),
      count: remainingCategories.reduce((total, category) => total + category.count, 0),
    },
  ];
}

function categoryInfo(
  categoryId: string,
  categoryInfoMap: Map<string, HistoryCategoryInfo>,
): HistoryCategoryInfo {
  if (categoryId.length === 0) {
    return { name: "未分類", color: "#AAB7C4" };
  }
  return categoryInfoMap.get(categoryId) ?? { name: "不明", color: "#AAB7C4" };
}

function addCategoryExpense(
  totals: Map<string, CategorySummary>,
  item: { categoryId: string; amountYen: number },
  categoryInfoMap: Map<string, HistoryCategoryInfo>,
) {
  const current = totals.get(item.categoryId);
  if (current) {
    current.totalAmountYen += item.amountYen;
    current.count += 1;
    return;
  }
  const info = categoryInfo(item.categoryId, categoryInfoMap);
  totals.set(item.categoryId, {
    categoryId: item.categoryId,
    categoryName: info.name,
    categoryColor: info.color,
    totalAmountYen: item.amountYen,
    count: 1,
  });
}

export function summarizeHistoryGroups(
  groups: SearchableHistoryGroup[],
  categoryInfoMap: Map<string, HistoryCategoryInfo>,
): HistoryAggregate {
  const categoryMap = new Map<string, CategorySummary>();
  let totalExpenseYen = 0;
  let totalIncomeYen = 0;
  let expenseCount = 0;
  let incomeCount = 0;

  for (const group of groups) {
    if (group.type === "income") {
      totalIncomeYen += group.amountYen;
      incomeCount += 1;
      continue;
    }

    totalExpenseYen += group.amountYen;
    expenseCount += 1;
    for (const item of group.items) {
      addCategoryExpense(categoryMap, item, categoryInfoMap);
    }
  }

  const byCategory = Array.from(categoryMap.values()).sort(
    (left, right) =>
      right.totalAmountYen - left.totalAmountYen ||
      left.categoryName.localeCompare(right.categoryName),
  );

  return {
    count: expenseCount + incomeCount,
    expenseCount,
    incomeCount,
    totalExpenseYen,
    totalIncomeYen,
    netAmountYen: totalIncomeYen - totalExpenseYen,
    byCategory,
  };
}

export function calculatePreviousHistoryPeriod(
  startDate: string | undefined,
  endDate: string | undefined,
): HistoryDateRange | null {
  if (startDate === undefined || endDate === undefined || startDate > endDate) {
    return null;
  }

  const days = inclusiveDayCount(startDate, endDate);
  const previousEndDate = addDays(startDate, -1);
  return {
    startDate: addDays(previousEndDate, -(days - 1)),
    endDate: previousEndDate,
  };
}

function percentageChange(current: number, previous: number): number | null {
  if (previous === 0) {
    return null;
  }
  return Math.round(((current - previous) / previous) * 100);
}

function topCategoryChanges(
  current: CategorySummary[],
  previous: CategorySummary[],
): HistoryCategoryChange[] {
  const previousByCategory = new Map(previous.map((category) => [category.categoryId, category]));
  const currentByCategory = new Map(current.map((category) => [category.categoryId, category]));
  const categoryIds = new Set([...currentByCategory.keys(), ...previousByCategory.keys()]);
  return Array.from(categoryIds)
    .map((categoryId) => {
      const currentCategory = currentByCategory.get(categoryId);
      const previousCategory = previousByCategory.get(categoryId);
      const currentAmountYen = currentCategory?.totalAmountYen ?? 0;
      const previousAmountYen = previousCategory?.totalAmountYen ?? 0;
      return {
        categoryId,
        categoryName: currentCategory?.categoryName ?? previousCategory?.categoryName ?? "不明",
        categoryColor:
          currentCategory?.categoryColor ?? previousCategory?.categoryColor ?? "#AAB7C4",
        currentAmountYen,
        previousAmountYen,
        diffAmountYen: currentAmountYen - previousAmountYen,
        diffRatePercent: percentageChange(currentAmountYen, previousAmountYen),
      };
    })
    .sort(
      (left, right) =>
        Math.abs(right.diffAmountYen) - Math.abs(left.diffAmountYen) ||
        left.categoryName.localeCompare(right.categoryName),
    )
    .slice(0, 5);
}

export function buildHistoryComparison({
  current,
  currentStartDate,
  currentEndDate,
  previous,
  previousPeriod,
}: {
  current: HistoryAggregate;
  currentStartDate: string;
  currentEndDate: string;
  previous: HistoryAggregate;
  previousPeriod: HistoryDateRange;
}): HistoryComparison {
  return {
    currentStartDate,
    currentEndDate,
    previousStartDate: previousPeriod.startDate,
    previousEndDate: previousPeriod.endDate,
    current,
    previous,
    diffExpenseYen: current.totalExpenseYen - previous.totalExpenseYen,
    diffIncomeYen: current.totalIncomeYen - previous.totalIncomeYen,
    diffNetYen: current.netAmountYen - previous.netAmountYen,
    categoryChanges: topCategoryChanges(current.byCategory, previous.byCategory),
    hasPreviousData: previous.count > 0,
  };
}
