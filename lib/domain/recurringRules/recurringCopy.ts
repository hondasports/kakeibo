export const RECURRING_ENTRY_LABEL = "いつもの支出・収入";

export function formatRecurringOccurrenceDate(date: string): string {
  const [, month, day] = date.split("-");
  return `${Number(month)}/${Number(day)}`;
}
