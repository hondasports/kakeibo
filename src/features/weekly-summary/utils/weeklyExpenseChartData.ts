import { calculateWeekEndDate } from "../../../../lib/domain/week/weekDates";
import { formatYen } from "../../../../lib/domain/common/currency";
import {
  buildCategorySeries,
  buildCategoryValues,
  type CategorySeries,
  type ChartCategory,
} from "../../../utils/chartSeries";
import { formatDateForDisplay } from "../../../utils/date";
import { calcWeeklySummaryPrevWeekDiff } from "./prevWeekComparison";

export { MAX_STACKED_CATEGORIES } from "../../../utils/chartSeries";
export type WeeklyCategoryBreakdown = ChartCategory;

type WeeklyExpenseChartItem = {
  weekStartDate: string;
  weekEndDate: string;
  label: string;
  amount: number;
  previousDiff: number | null;
  averageDiff: number | null;
  averageRate: number | null;
  byCategory: WeeklyCategoryBreakdown[];
};

export type WeeklyExpenseChartData = {
  items: WeeklyExpenseChartItem[];
  series: CategorySeries[];
  dataset: Array<Record<string, string | number>>;
};

type WeeklyExpenseSource = {
  weekStartDate: string;
  totalAmountYen: number;
  byCategory?: WeeklyCategoryBreakdown[];
};

function totalCategoriesAcrossWeeks(weeks: WeeklyExpenseSource[]): ChartCategory[] {
  const totals = new Map<string, ChartCategory>();
  for (const week of weeks) {
    for (const category of week.byCategory ?? []) {
      const current = totals.get(category.categoryId);
      if (current) {
        current.totalAmountYen += category.totalAmountYen;
      } else {
        totals.set(category.categoryId, { ...category });
      }
    }
  }
  return Array.from(totals.values());
}

function getWeekLabel(weekStartDate: string, distance: number, isCurrentWeek: boolean) {
  if (!isCurrentWeek) return `${formatDateForDisplay(weekStartDate)}週`;
  if (distance === 0) return "今週";
  return distance === 1 ? "先週" : `${distance}週前`;
}

function compareWeekSpending(weeks: WeeklyExpenseSource[], index: number) {
  const amount = weeks[index].totalAmountYen;
  const previousWeek = weeks[index - 1];
  const previousTwo = weeks.slice(Math.max(0, index - 2), index);
  const average =
    previousTwo.length > 0
      ? previousTwo.reduce((sum, week) => sum + week.totalAmountYen, 0) / previousTwo.length
      : 0;
  return {
    previousDiff: calcWeeklySummaryPrevWeekDiff(amount, previousWeek?.totalAmountYen ?? null),
    averageDiff: average !== 0 ? Math.round(amount - average) : null,
    averageRate: average !== 0 ? Math.round(((amount - average) / average) * 100) : null,
  };
}

function buildWeeklyDataset(
  items: WeeklyExpenseChartItem[],
  weeks: WeeklyExpenseSource[],
  series: CategorySeries[],
) {
  if (series.length === 0) return items.map(({ label, amount }) => ({ label, amount }));
  return items.map(({ label, weekStartDate }) => {
    const source = weeks.find((week) => week.weekStartDate === weekStartDate);
    return { label, ...buildCategoryValues(series, source?.byCategory ?? []) };
  });
}

export function buildWeeklyExpenseChartData({
  weeks,
  targetWeekStartDate,
  currentWeekStartDate,
}: {
  weeks: WeeklyExpenseSource[];
  targetWeekStartDate: string;
  currentWeekStartDate: string;
}): WeeklyExpenseChartData {
  const sortedWeeks = [...weeks].sort((a, b) => a.weekStartDate.localeCompare(b.weekStartDate));
  const displayStartIndex = Math.max(0, sortedWeeks.length - 3);
  const displayWeeks = sortedWeeks.slice(displayStartIndex);
  const isCurrentWeek = targetWeekStartDate === currentWeekStartDate;

  const items = displayWeeks.map((week, index) => ({
    weekStartDate: week.weekStartDate,
    weekEndDate: calculateWeekEndDate(week.weekStartDate),
    label: getWeekLabel(week.weekStartDate, displayWeeks.length - 1 - index, isCurrentWeek),
    amount: week.totalAmountYen,
    ...compareWeekSpending(sortedWeeks, displayStartIndex + index),
    byCategory: week.byCategory ?? [],
  }));

  const series = buildCategorySeries(totalCategoriesAcrossWeeks(displayWeeks));
  const dataset = buildWeeklyDataset(items, displayWeeks, series);
  return { items, series, dataset };
}

export function formatWeeklyExpenseTooltipHeading(item: WeeklyExpenseChartItem): string {
  const range = `${formatDateForDisplay(item.weekStartDate)}〜${formatDateForDisplay(item.weekEndDate)}`;
  return `${range}｜支出合計 ${formatYen(item.amount)}`;
}
