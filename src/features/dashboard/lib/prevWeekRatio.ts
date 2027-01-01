/** 前週比（指数）を、100% を基準にした矢印付きの表示文字列にする。 */
export function formatPrevWeekRatioWithArrow(ratio: number | null): string {
  if (ratio === null) {
    return "前週データなし";
  }
  if (ratio === 100) {
    return "100%";
  }
  const arrow = ratio > 100 ? " ↑" : " ↓";
  return `${ratio}%${arrow}`;
}
