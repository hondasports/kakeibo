import {
  addDays as addDomainDays,
  getTodayDateStringInJapan,
  isValidIsoDateString,
} from "../../../../lib/domain/common/date";
import {
  calculateRelativeWeekStartDate,
  calculateWeekEndDate,
  calculateWeekStartDate,
  DEFAULT_WEEK_START_DAY,
  getWeekEndDay,
} from "../../../../lib/domain/week/weekDates";
import { WEEKDAY_LABELS } from "../../../utils/date";

export { DEFAULT_WEEK_START_DAY, getWeekEndDay };

// 週ナビゲーションは従来1000年未満の年を拒否していた。共通の暦日検証は0100年以降を
// 受理するため、URL・週移動の既存挙動を保つ範囲をここで重ねる。
function isValidWeekNavigationDate(dateStr: string): boolean {
  return Number(dateStr.slice(0, 4)) >= 1000 && isValidIsoDateString(dateStr);
}

export function normalizeWeekStartDate(
  dateStr: string,
  weekStartDay: number = DEFAULT_WEEK_START_DAY,
): string | null {
  if (!isValidWeekNavigationDate(dateStr)) {
    return null;
  }

  return calculateWeekStartDate(dateStr, weekStartDay);
}

export function addDays(dateStr: string, days: number): string {
  if (!isValidWeekNavigationDate(dateStr)) {
    throw new Error(`Invalid date: ${dateStr}`);
  }

  return addDomainDays(dateStr, days);
}

export function addWeeks(weekStartDate: string, weeks: number): string {
  if (!isValidWeekNavigationDate(weekStartDate)) {
    throw new Error(`Invalid weekStartDate: ${weekStartDate}`);
  }

  return calculateRelativeWeekStartDate(weekStartDate, weeks);
}

export function getWeekEndDate(weekStartDate: string): string {
  if (!isValidWeekNavigationDate(weekStartDate)) {
    throw new Error(`Invalid weekStartDate: ${weekStartDate}`);
  }

  return calculateWeekEndDate(weekStartDate);
}

export function isFutureWeek(weekStartDate: string, currentWeekStartDate: string): boolean {
  return weekStartDate > currentWeekStartDate;
}

/** JST の現在日付から指定曜日始まりの週開始日を計算する。 */
export function getCurrentWeekStartDate(weekStartDay: number = DEFAULT_WEEK_START_DAY): string {
  return calculateWeekStartDate(getTodayDateStringInJapan(), weekStartDay);
}

/**
 * weekStartDate から weekEndDate までの日付リストを生成する。
 */
export function generateWeekDays(
  weekStartDate: string,
  weekEndDate: string,
): Array<{ label: string; date: string; isoDate: string }> {
  const start = new Date(`${weekStartDate}T00:00:00Z`);
  const end = new Date(`${weekEndDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return [];
  }

  const days: Array<{ label: string; date: string; isoDate: string }> = [];
  const endIsoDate = addDomainDays(weekEndDate, 0);
  for (
    let isoDate = addDomainDays(weekStartDate, 0);
    isoDate <= endIsoDate;
    isoDate = addDomainDays(isoDate, 1)
  ) {
    const current = new Date(`${isoDate}T00:00:00Z`);
    const m = current.getUTCMonth() + 1;
    const d = current.getUTCDate();
    days.push({
      label: WEEKDAY_LABELS[current.getUTCDay()],
      date: `${m}/${d}`,
      isoDate,
    });
  }
  return days;
}

/**
 * 週の開始日と終了日を日本語形式の文字列にフォーマットする。
 * 例: "2026年5月18日 - 5月24日"
 */
export function formatWeekPeriod(weekStartDate: string, weekEndDate: string): string {
  const start = new Date(`${weekStartDate}T00:00:00Z`);
  const end = new Date(`${weekEndDate}T00:00:00Z`);
  const sy = start.getUTCFullYear();
  const sm = start.getUTCMonth() + 1;
  const sd = start.getUTCDate();
  const em = end.getUTCMonth() + 1;
  const ed = end.getUTCDate();
  return `${sy}年${sm}月${sd}日 - ${em}月${ed}日`;
}
