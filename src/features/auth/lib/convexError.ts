import { ConvexError } from "convex/values";

const JAPANESE_TEXT = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;

/**
 * Convex の失敗から、画面に出してよい文言を取り出す。
 * サーバーが ConvexError に渡した日本語の文言だけを返し、それ以外は fallbackMessage を返す。
 *
 * error.message は使わない。Convex クライアントが関数名・Request ID・スタックを付けて組み立てた
 * 開発者向けの文字列で、サーバーの文言は error.data にだけそのまま入るため。
 */
export function getConvexErrorMessage(error: unknown, fallbackMessage: string): string {
  if (!(error instanceof ConvexError)) return fallbackMessage;
  const data: unknown = error.data;
  // 英語の文言は開発者向けなので出さない。
  return typeof data === "string" && JAPANESE_TEXT.test(data) ? data : fallbackMessage;
}
