// /export のCSV生成。円整数・日付はYYYY-MM-DDのまま出力し、
// 金額・件数がサマリー・履歴検索と照合できるようにする。
import { getMonthEndDate, isValidIsoDateString } from "../common/date";
import { addMonths, getMonthStartDate } from "../common/month";
import { ENTRY_KIND_LABELS, type EntryKind } from "../common/entryKind";

export type ExportEntryKind = EntryKind;

export type ExportCsvRow = {
  date: string;
  kind: ExportEntryKind;
  title: string;
  categoryName: string;
  amountYen: number;
  memo: string;
};

export const EXPORT_CSV_HEADERS = ["日付", "種別", "タイトル", "カテゴリ", "金額", "メモ"] as const;

function csvEscape(value: string): string {
  // Excel等で数式として評価されないよう、式になりうる先頭文字（先頭空白を挟む場合を含む）は ' でエスケープする。
  const sanitized = /^\s*[\t\r\n=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(sanitized) ? `"${sanitized.replace(/"/g, '""')}"` : sanitized;
}

export function buildExportCsv(rows: ExportCsvRow[]): string {
  const lines = rows.map((row) =>
    [
      row.date,
      ENTRY_KIND_LABELS[row.kind],
      row.title,
      row.categoryName,
      String(row.amountYen),
      row.memo,
    ]
      .map(csvEscape)
      .join(","),
  );
  return [EXPORT_CSV_HEADERS.join(","), ...lines].join("\r\n");
}

// 1回のクエリに読み取り上限があるため、期間は月単位に分割して取得する。
export function splitDateRangeIntoMonths(
  startDate: string,
  endDate: string,
): Array<{ startDate: string; endDate: string }> {
  if (!isValidIsoDateString(startDate) || !isValidIsoDateString(endDate) || startDate > endDate) {
    return [];
  }
  const ranges: Array<{ startDate: string; endDate: string }> = [];
  const lastMonth = endDate.slice(0, 7);
  for (let month = startDate.slice(0, 7); ; month = addMonths(month, 1)) {
    const monthStart = getMonthStartDate(month);
    ranges.push({
      startDate: monthStart < startDate ? startDate : monthStart,
      endDate: month === lastMonth ? endDate : getMonthEndDate(monthStart),
    });
    if (month === lastMonth) return ranges;
  }
}
