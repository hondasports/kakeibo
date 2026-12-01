export const OTHER_SERIES_DATA_KEY = "other";

export function toSeriesDataKey(categoryId: string): string {
  return `c:${encodeURIComponent(categoryId)}`;
}
