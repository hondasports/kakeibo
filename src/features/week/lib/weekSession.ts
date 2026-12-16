/** 週次セッションの読み込みに失敗したときに表示する共通メッセージ（入力・ダッシュボード共通） */
export const WEEK_SESSION_LOAD_ERROR_MESSAGE =
  "週次セッションの読み込みに失敗しました。もう一度お試しください。";

/** JSTの今日が週セッションの範囲外なら true。日付文字列どうしの比較で判定する。 */
export function isTodayOutsideWeek(
  today: string,
  weekSession: { weekStartDate: string; weekEndDate: string },
): boolean {
  return today < weekSession.weekStartDate || today > weekSession.weekEndDate;
}
