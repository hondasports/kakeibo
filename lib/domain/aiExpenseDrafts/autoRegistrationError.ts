/**
 * 自動登録の失敗理由（ユーザー向け文言）の知識。
 * 一覧の ready カードへそのまま表示するため、次の行動が分かる文言にする。
 */

/** 登録に必要な項目（日付・金額・カテゴリ等）が不足しているとき。 */
export const AUTO_REGISTRATION_MISSING_FIELDS_MESSAGE =
  "登録に必要な項目が不足しているため、自動登録できませんでした。下書きを開いて内容を確認してください。";

/** 明細・税内訳・合計の確認が残っているとき。 */
export const AUTO_REGISTRATION_REVIEW_REQUIRED_MESSAGE =
  "内容の確認が必要なため、自動登録できませんでした。下書きを開いて確認・保存すると登録されます。";

/** カテゴリが削除・無効化されているとき。 */
export const AUTO_REGISTRATION_CATEGORY_UNAVAILABLE_MESSAGE =
  "カテゴリが削除または無効になっているため、自動登録できませんでした。下書きを開いてカテゴリを選び直してください。";

/** レシートを追加したメンバーがグループにいないとき。 */
export const AUTO_REGISTRATION_ACTOR_UNAVAILABLE_MESSAGE =
  "レシートを追加したメンバーがグループにいないため、自動登録できませんでした。「まとめて登録」から登録してください。";

/**
 * buildDraftRegistrationItems の失敗をユーザー向け理由へ変換する。
 * 税未確定の文言は既にユーザー向けなのでそのまま使い、
 * 内部向けの英語メッセージは一覧へ出さず確認導線の文言へ寄せる。
 */
export function getAutoRegistrationItemsFailureMessage(error: unknown): string {
  if (error instanceof Error && error.message.startsWith("税額または")) {
    return error.message;
  }
  return AUTO_REGISTRATION_REVIEW_REQUIRED_MESSAGE;
}
