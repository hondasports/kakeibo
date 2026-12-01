import { designTokens } from "../designTokens";
import type { CategorySummary } from "../../lib/domain/receipt/summary";

export type ChartCategory = Omit<CategorySummary, "count">;
export type CategorySeries = { dataKey: string; label: string; color: string };

export const MAX_STACKED_CATEGORIES = 5;
export const OTHER_SERIES_DATA_KEY = "other";

export function toSeriesDataKey(categoryId: string): string {
  return `c:${encodeURIComponent(categoryId)}`;
}

export function buildCategorySeries(categories: ChartCategory[]): CategorySeries[] {
  const ranked = [...categories].sort((a, b) => b.totalAmountYen - a.totalAmountYen);
  const series = ranked.slice(0, MAX_STACKED_CATEGORIES).map((category) => ({
    dataKey: toSeriesDataKey(category.categoryId),
    label: category.categoryName,
    color: category.categoryColor,
  }));
  if (ranked.length > MAX_STACKED_CATEGORIES) {
    series.push({
      dataKey: OTHER_SERIES_DATA_KEY,
      label: "その他",
      color: designTokens.color.brand.mist,
    });
  }
  return series;
}

export function buildCategoryValues(
  series: CategorySeries[],
  categories: ChartCategory[],
): Record<string, number> {
  const values: Record<string, number> = Object.fromEntries(
    series.map(({ dataKey }) => [dataKey, 0]),
  );
  for (const category of categories) {
    const key = toSeriesDataKey(category.categoryId);
    if (key in values) {
      values[key] = category.totalAmountYen;
    } else if (OTHER_SERIES_DATA_KEY in values) {
      values[OTHER_SERIES_DATA_KEY] += category.totalAmountYen;
    }
  }
  return values;
}
