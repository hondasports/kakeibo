/** 必須文字列の trim・長さ検証で共通の失敗理由。上限値は各フィールドで定義する。 */
export type RequiredTextValidationError = "empty" | "too_long";

/** 文字列を trim し、空文字の場合は undefined を返す */
export function trimOptional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}
