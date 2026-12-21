import {
  summarizeByCategory,
  summarizeReceipts,
  type CategorySummary,
} from "../../domain/receipt/summary";
import {
  mapSpendingEntryToSummaryReceipt,
  type CategoryInfoMap,
  type SummaryReceiptEntry,
} from "../../domain/receipt/summaryEntries";
import { getMonthStartDate } from "../../domain/common/month";
import {
  summarizeYearlyTrend,
  type YearlyMonthSource,
  type YearlySummary,
} from "../../domain/receipt/yearlySummary";
import type { IncomeListEntry, SpendingEntry } from "../../domain/receipt/spendingEntry";
import { calculateRelativeWeekStartDate } from "../../domain/week/weekDates";

export type SummaryStore = {
  getWeekSpendingEntries: (groupId: string, weekStartDate: string) => Promise<SpendingEntry[]>;
  getWeekIncomeEntries: (groupId: string, weekStartDate: string) => Promise<IncomeListEntry[]>;
  getMonthSpendingEntries: (groupId: string, monthStartDate: string) => Promise<SpendingEntry[]>;
  getMonthIncomeEntries: (groupId: string, monthStartDate: string) => Promise<IncomeListEntry[]>;
  getYearAggregationEntries: (groupId: string, year: string) => Promise<YearlyMonthSource[]>;
  buildCategoryInfoMap: (groupId: string, categoryIds: string[]) => Promise<CategoryInfoMap>;
};

export type WeekSummaryResult = {
  count: number;
  totalAmountYen: number;
  prevWeekReceiptCount: number;
  prevWeekTotalAmountYen: number | null;
};

export async function getPreviousWeekComparison(
  store: Pick<SummaryStore, "getWeekSpendingEntries">,
  groupId: string,
  weekStartDate: string,
) {
  const previousWeek = calculateRelativeWeekStartDate(weekStartDate, -1);
  const receipts = await store.getWeekSpendingEntries(groupId, previousWeek);
  const { count, totalAmountYen } = summarizeReceipts(receipts);
  return { prevWeekReceiptCount: count, prevWeekTotalAmountYen: count > 0 ? totalAmountYen : null };
}

function getCategoryIds(entryGroups: Array<Array<{ categoryId: string }>>): string[] {
  const ids = new Set<string>();
  for (const entries of entryGroups) {
    for (const entry of entries) {
      ids.add(entry.categoryId);
    }
  }
  return Array.from(ids);
}

function summarizeSpendingDetails(receipts: SpendingEntry[], categories: CategoryInfoMap) {
  return {
    ...summarizeReceipts(receipts),
    byCategory: summarizeByCategory(receipts, categories),
    receipts: receipts.map((entry) => mapSpendingEntryToSummaryReceipt(entry, categories)),
  };
}

function summarizeIncomeDetails(incomes: IncomeListEntry[]) {
  const { count, totalAmountYen } = summarizeReceipts(incomes);
  return { totalIncomeYen: totalAmountYen, incomeCount: count, incomes };
}

export async function getWeekSummary(
  store: SummaryStore,
  groupId: string,
  args: { weekStartDate: string },
): Promise<WeekSummaryResult> {
  const receipts = await store.getWeekSpendingEntries(groupId, args.weekStartDate);
  const comparison = await getPreviousWeekComparison(store, groupId, args.weekStartDate);
  return { ...summarizeReceipts(receipts), ...comparison };
}

export type WeekSummaryWithCategoriesResult = {
  count: number;
  totalAmountYen: number;
  totalIncomeYen: number;
  incomeCount: number;
  byCategory: CategorySummary[];
  prevWeekReceiptCount: number;
  prevWeekTotalAmountYen: number | null;
  receipts: SummaryReceiptEntry[];
  incomes: IncomeListEntry[];
};

export async function getWeekSummaryWithCategories(
  store: SummaryStore,
  groupId: string,
  args: { weekStartDate: string },
): Promise<WeekSummaryWithCategoriesResult> {
  const receipts = await store.getWeekSpendingEntries(groupId, args.weekStartDate);
  const comparison = await getPreviousWeekComparison(store, groupId, args.weekStartDate);
  const categories = await store.buildCategoryInfoMap(groupId, getCategoryIds([receipts]));
  const spending = summarizeSpendingDetails(receipts, categories);
  const incomes = await store.getWeekIncomeEntries(groupId, args.weekStartDate);
  return { ...spending, ...summarizeIncomeDetails(incomes), ...comparison };
}

export type FourWeeksSummaryResult = {
  /** 直近4週分の集計データ。古い順（昇順）で返す */
  weeks: Array<{
    weekStartDate: string;
    totalAmountYen: number;
    byCategory: CategorySummary[];
  }>;
  /** 支出合計が0円を超える週の数（グラフ表示判定に使用） */
  weekCount: number;
};

async function loadFourWeeksOfSpending(store: SummaryStore, groupId: string, targetWeek: string) {
  const weeks: Array<{ weekStartDate: string; receipts: SpendingEntry[] }> = [];
  for (let offset = 0; offset < 4; offset++) {
    const weekStartDate = calculateRelativeWeekStartDate(targetWeek, -offset);
    const receipts = await store.getWeekSpendingEntries(groupId, weekStartDate);
    weeks.push({ weekStartDate, receipts });
  }
  return weeks;
}

export async function getFourWeeksSummary(
  store: SummaryStore,
  groupId: string,
  args: { weekStartDate: string },
): Promise<FourWeeksSummaryResult> {
  const newestFirst = await loadFourWeeksOfSpending(store, groupId, args.weekStartDate);
  const categoryIds = getCategoryIds(newestFirst.map((week) => week.receipts));
  const categories = await store.buildCategoryInfoMap(groupId, categoryIds);

  const weeks = newestFirst.reverse().map(({ weekStartDate, receipts }) => ({
    weekStartDate,
    totalAmountYen: summarizeReceipts(receipts).totalAmountYen,
    byCategory: summarizeByCategory(receipts, categories),
  }));
  return { weeks, weekCount: weeks.filter((week) => week.totalAmountYen > 0).length };
}

export type MonthlySummaryWithCategoriesResult = {
  count: number;
  totalAmountYen: number;
  totalIncomeYen: number;
  netAmountYen: number;
  incomeCount: number;
  byCategory: CategorySummary[];
  receipts: SummaryReceiptEntry[];
  incomes: IncomeListEntry[];
};

export async function getMonthSummaryWithCategories(
  store: SummaryStore,
  groupId: string,
  args: { month: string },
): Promise<MonthlySummaryWithCategoriesResult> {
  const monthStartDate = getMonthStartDate(args.month);
  const receipts = await store.getMonthSpendingEntries(groupId, monthStartDate);
  const incomes = await store.getMonthIncomeEntries(groupId, monthStartDate);

  const categories = await store.buildCategoryInfoMap(groupId, getCategoryIds([receipts]));
  const spending = summarizeSpendingDetails(receipts, categories);
  const income = summarizeIncomeDetails(incomes);
  return { ...spending, ...income, netAmountYen: income.totalIncomeYen - spending.totalAmountYen };
}

export async function getYearSummary(
  store: SummaryStore,
  groupId: string,
  args: { year: string },
): Promise<YearlySummary> {
  const monthSources = await store.getYearAggregationEntries(groupId, args.year);
  const categoryIds = getCategoryIds(monthSources.map((source) => source.expenses));
  const categoryInfoMap = await store.buildCategoryInfoMap(groupId, categoryIds);
  return summarizeYearlyTrend({
    year: args.year,
    months: monthSources,
    categoryInfoMap,
  });
}
