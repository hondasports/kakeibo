import { buildEmailUrl } from "../../email/url";

export const LINE_IMAGE_REVIEW_PATH = "/weeks/current/input";

export const LINE_IMAGE_FETCH_FAILED_MESSAGE =
  "画像を取得できませんでした。時間をおいて送り直してください。";

export const LINE_IMAGE_INVALID_MESSAGE =
  "対応していない画像形式です。JPEG / PNG / WebP / GIF を送るか、Webから登録してください。";

export const LINE_IMAGE_TOO_LARGE_MESSAGE =
  "画像サイズが大きすぎます。別の画像を送るか、Webから登録してください。";

export const LINE_IMAGE_CONSENT_REQUIRED_MESSAGE =
  "レシート画像の外部送信に同意が必要です。kakeiboのWeb設定で同意したあと、もう一度送ってください。";

export function buildLineImageReviewUrl(): string {
  return buildEmailUrl(LINE_IMAGE_REVIEW_PATH);
}

/** 下書き作成時の返信モード。不明な場合は undefined（再送時など）。 */
type LineImageDraftCreatedReplyMode = "auto_registration_scheduled" | "not_ready";

export function formatLineImageDraftCreatedReply(
  reviewUrl: string,
  mode?: LineImageDraftCreatedReplyMode,
): string {
  if (mode === "auto_registration_scheduled") {
    return [
      "レシートを読み取りました。支出に自動登録します。登録結果はWebで確認できます。",
      reviewUrl,
    ].join("\n");
  }
  if (mode === "not_ready") {
    return [
      "レシートの下書きを作成しました。確認が必要な項目があるので、Webの入力画面で確認してください。",
      reviewUrl,
    ].join("\n");
  }
  return [
    "レシートを受け付けました。問題のないものは支出に自動登録します。確認が必要なものはWebの入力画面に残っています。",
    reviewUrl,
  ].join("\n");
}

export function formatLineImageAnalysisFailedReply(reviewUrl: string): string {
  return [
    "画像の解析に失敗しました。Webの入力画面で下書きを確認するか、手入力してください。",
    reviewUrl,
  ].join("\n");
}
