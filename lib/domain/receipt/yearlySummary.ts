import { getYearMonths } from "../common/year";
import { summarizeByCategory, summarizeReceipts, type CategorySummary } from "./summary";
import type { CategoryInfoMap } from "./summaryEntries";

export type YearlyMonthSource = {
  month: string;
  expenses: Array<{ amountYen: number; categoryId: string }>;
  incomes: Array<{ amountYen: number }>;
};

type PeriodSummary = {
  totalAmountYen: number;
  totalIncomeYen: number;
  netAmountYen: number;
  count: number;
  incomeCount: number;
  byCategory: CategorySummary[];
};

type YearlyMonthPoint = PeriodSummary & { month: string };

export type YearlySummary = PeriodSummary & {
  year: string;
  months: YearlyMonthPoint[];
};

function getMonthSourcesForYear(year: string, months: YearlyMonthSource[]): YearlyMonthSource[] {
  const calendarMonths = getYearMonths(year);
  const byMonth = new Map(months.map((source) => [source.month, source]));
  return calendarMonths.map((month) => {
    const source = byMonth.get(month);
    return { month, expenses: source?.expenses ?? [], incomes: source?.incomes ?? [] };
  });
}

function summarizePeriod(
  expenses: YearlyMonthSource["expenses"],
  income: { count: number; totalAmountYen: number },
  categoryInfoMap: CategoryInfoMap,
): PeriodSummary {
  const { count, totalAmountYen } = summarizeReceipts(expenses);
  return {
    totalAmountYen,
    totalIncomeYen: income.totalAmountYen,
    netAmountYen: income.totalAmountYen - totalAmountYen,
    count,
    incomeCount: income.count,
    byCategory: summarizeByCategory(expenses, categoryInfoMap),
  };
}

function summarizeMonth(
  source: YearlyMonthSource,
  categoryInfoMap: CategoryInfoMap,
): YearlyMonthPoint {
  return {
    month: source.month,
    ...summarizePeriod(source.expenses, summarizeReceipts(source.incomes), categoryInfoMap),
  };
}

export function summarizeYearlyTrend({
  year,
  months,
  categoryInfoMap,
}: {
  year: string;
  months: YearlyMonthSource[];
  categoryInfoMap: CategoryInfoMap;
}): YearlySummary {
  const sources = getMonthSourcesForYear(year, months);
  const monthPoints = sources.map((source) => summarizeMonth(source, categoryInfoMap));
  const expenses = sources.flatMap((source) => source.expenses);
  const income = {
    count: monthPoints.reduce((sum, point) => sum + point.incomeCount, 0),
    totalAmountYen: monthPoints.reduce((sum, point) => sum + point.totalIncomeYen, 0),
  };

  return { year, ...summarizePeriod(expenses, income, categoryInfoMap), months: monthPoints };
}
