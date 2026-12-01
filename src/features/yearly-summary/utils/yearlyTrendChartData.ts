import type { YearlySummary } from "../../../../lib/domain/receipt/yearlySummary";
import { formatYen } from "../../../../lib/domain/common/currency";
import {
  buildCategorySeries,
  buildCategoryValues,
  type CategorySeries,
} from "../../../utils/chartSeries";

export { MAX_STACKED_CATEGORIES } from "../../../utils/chartSeries";

export type YearlyTrendChartData = {
  labels: string[];
  expense: number[];
  income: number[];
  series: CategorySeries[];
  dataset: Array<Record<string, string | number>>;
};

type YearlyBalanceLineSeries = {
  color: string;
  dataKey: string;
  label: string;
  valueFormatter: (value: number | null, context: { dataIndex: number }) => string;
};

type YearlyCategoryLineSeries = {
  area: true;
  color: string;
  dataKey: string;
  label: string;
  stack: "category";
};

export function buildYearlyTrendChartData(summary: YearlySummary): YearlyTrendChartData {
  const series = buildCategorySeries(summary.byCategory);
  const labels = summary.months.map((month) => `${Number(month.month.slice(5))}月`);
  const expense = summary.months.map((month) => month.totalAmountYen);
  const income = summary.months.map((month) => month.totalIncomeYen);
  const dataset = summary.months.map((month, index) => ({
    label: labels[index],
    expense: month.totalAmountYen,
    income: month.totalIncomeYen,
    ...buildCategoryValues(series, month.byCategory),
  }));

  return { labels, expense, income, series, dataset };
}

/**
 * グラフの代替テキスト。モードに応じて月ごとの支出・収入、
 * またはカテゴリ別内訳をテキストで列挙する（スクリーンリーダー向け）。
 */
export function buildYearlyChartAriaLabel(
  mode: "balance" | "category",
  chartData: YearlyTrendChartData,
): string {
  if (mode === "balance") {
    const months = chartData.dataset.map(
      (row) =>
        `${String(row.label)} 支出${formatYen(Number(row.expense))} 収入${formatYen(
          Number(row.income),
        )}`,
    );
    return `月ごとの収支推移グラフ。${months.join("。")}`;
  }

  const months = chartData.dataset.map(
    (row) =>
      `${String(row.label)} ` +
      chartData.series
        .map((entry) => `${entry.label}${formatYen(Number(row[entry.dataKey] ?? 0))}`)
        .join("、"),
  );
  return `カテゴリ別の積み上げ面グラフ。${months.join("。")}`;
}

export function formatYearlyBalanceTooltip(
  monthLabel: string,
  expenseYen: number,
  incomeYen: number,
): string {
  return `${monthLabel}｜支出 ${formatYen(expenseYen)}｜収入 ${formatYen(incomeYen)}`;
}

export function formatYearlyBalanceSeriesValue(
  labels: string[],
  expense: number[],
  income: number[],
  dataIndex: number,
): string {
  return formatYearlyBalanceTooltip(
    labels[dataIndex] ?? "",
    expense[dataIndex] ?? 0,
    income[dataIndex] ?? 0,
  );
}

export function buildYearlyLineSeries(
  mode: "balance",
  chartData: YearlyTrendChartData,
  colors: { expense: string; income: string },
): YearlyBalanceLineSeries[];
export function buildYearlyLineSeries(
  mode: "category",
  chartData: YearlyTrendChartData,
  colors: { expense: string; income: string },
): YearlyCategoryLineSeries[];
export function buildYearlyLineSeries(
  mode: "balance" | "category",
  chartData: YearlyTrendChartData,
  colors: { expense: string; income: string },
): YearlyBalanceLineSeries[] | YearlyCategoryLineSeries[];
export function buildYearlyLineSeries(
  mode: "balance" | "category",
  chartData: YearlyTrendChartData,
  colors: { expense: string; income: string },
): YearlyBalanceLineSeries[] | YearlyCategoryLineSeries[] {
  if (mode === "balance") {
    const valueFormatter: YearlyBalanceLineSeries["valueFormatter"] = (_value, { dataIndex }) =>
      formatYearlyBalanceSeriesValue(
        chartData.labels,
        chartData.expense,
        chartData.income,
        dataIndex,
      );
    return [
      { color: colors.expense, dataKey: "expense", label: "支出", valueFormatter },
      { color: colors.income, dataKey: "income", label: "収入", valueFormatter },
    ];
  }

  return chartData.series.map((entry): YearlyCategoryLineSeries => ({
    area: true,
    color: entry.color,
    dataKey: entry.dataKey,
    label: entry.label,
    stack: "category",
  }));
}
