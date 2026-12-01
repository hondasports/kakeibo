import { addDays, getMonthEndDate } from "../common/date";
import { calculateWeekStartDate } from "../week/weekDates";
import type { ExpenseSearchFilters, SearchableHistoryGroup } from "./filter";
import { ExpenseSearchDomainError } from "./searchResult";
import { getHistoryTrendRangeError, inclusiveDayCount, type HistoryDateRange } from "./trendRange";

export const HISTORY_TREND_GRANULARITIES = ["day", "week", "month"] as const;

type HistoryTrendGranularity = (typeof HISTORY_TREND_GRANULARITIES)[number];

export type HistoryTrendPoint = {
  key: string;
  startDate: string;
  endDate: string;
  granularity: HistoryTrendGranularity;
  totalExpenseYen: number;
  totalIncomeYen: number;
  netAmountYen: number;
};

function getDateRange(
  groups: SearchableHistoryGroup[],
  filters: ExpenseSearchFilters,
): HistoryDateRange | null {
  let firstDate: string | undefined;
  let lastDate: string | undefined;
  if (filters.startDate === undefined || filters.endDate === undefined) {
    for (const group of groups) {
      const date = group.date;
      if (firstDate === undefined || date < firstDate) firstDate = date;
      if (lastDate === undefined || date > lastDate) lastDate = date;
    }
  }
  const startDate = filters.startDate ?? firstDate;
  const endDate = filters.endDate ?? lastDate;
  if (startDate === undefined || endDate === undefined || startDate > endDate) {
    return null;
  }
  return { startDate, endDate };
}

function chooseHistoryTrendGranularity(
  startDate: string,
  endDate: string,
): HistoryTrendGranularity {
  const days = inclusiveDayCount(startDate, endDate);
  if (days <= 31) {
    return "day";
  }
  if (days <= 180) {
    return "week";
  }
  return "month";
}

function bucketStart(date: string, granularity: HistoryTrendGranularity): string {
  switch (granularity) {
    case "day":
      return date;
    case "week":
      return calculateWeekStartDate(date, 1).padStart(10, "0");
    case "month":
      return `${date.slice(0, 7)}-01`;
  }
}

function bucketEnd(start: string, endDate: string, granularity: HistoryTrendGranularity): string {
  switch (granularity) {
    case "day":
      return start;
    case "week":
      return addDays(start, Math.min(6, inclusiveDayCount(start, endDate) - 1)).padStart(10, "0");
    case "month": {
      const monthEnd = getMonthEndDate(start);
      return monthEnd < endDate ? monthEnd : endDate;
    }
  }
}

function createTrendPoints(range: HistoryDateRange, granularity: HistoryTrendGranularity) {
  const points = new Map<string, HistoryTrendPoint>();
  let start = bucketStart(range.startDate, granularity);
  while (start <= range.endDate) {
    const startDate = start < range.startDate ? range.startDate : start;
    const endDate = bucketEnd(start, range.endDate, granularity);
    points.set(start, {
      key: startDate,
      startDate,
      endDate,
      granularity,
      totalExpenseYen: 0,
      totalIncomeYen: 0,
      netAmountYen: 0,
    });
    if (endDate >= range.endDate) break;
    start = addDays(endDate, 1).padStart(10, "0");
  }
  return points;
}

export function buildHistoryTrend(
  groups: SearchableHistoryGroup[],
  filters: ExpenseSearchFilters,
): HistoryTrendPoint[] {
  const range = getDateRange(groups, filters);
  if (range === null) return [];
  const error = getHistoryTrendRangeError(range.startDate, range.endDate);
  if (error !== null) throw new ExpenseSearchDomainError(error);

  const granularity = chooseHistoryTrendGranularity(range.startDate, range.endDate);
  const points = createTrendPoints(range, granularity);
  for (const group of groups) {
    const date = group.date;
    if (date < range.startDate || date > range.endDate) continue;
    const point = points.get(bucketStart(date, granularity));
    if (point === undefined) continue;
    if (group.type === "income") {
      point.totalIncomeYen += group.amountYen;
    } else {
      point.totalExpenseYen += group.amountYen;
    }
    point.netAmountYen = point.totalIncomeYen - point.totalExpenseYen;
  }
  return Array.from(points.values());
}
