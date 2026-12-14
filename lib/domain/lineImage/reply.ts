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

/** 下書き作成時の自動登録結果。不明な場合は undefined（再送時など）。 */
export type LineImageDraftCreatedOutcome =
  | "registered"
  | "already_registered"
  | "not_ready"
  | "failed";

export function formatLineImageDraftCreatedReply(
  reviewUrl: string,
  outcome?: LineImageDraftCreatedOutcome,
): string {
  if (outcome === "registered" || outcome === "already_registered") {
    return ["レシートを支出に登録しました。内容はWebで確認できます。", reviewUrl].join("\n");
  }
  if (outcome === "failed") {
    return [
      "レシートを読み取りましたが、自動登録できませんでした。Webの入力画面で内容を確認して登録してください。",
      reviewUrl,
    ].join("\n");
  }
  if (outcome === "not_ready") {
    return [
      "レシートの下書きを作成しました。確認が必要な項目があるので、Webの入力画面で確認してください。",
      reviewUrl,
    ].join("\n");
  }
  return [
    "レシートを解析しました。問題のないものは支出に登録済みです。確認が必要なものはWebの入力画面に残っています。",
    reviewUrl,
  ].join("\n");
}

export function formatLineImageAnalysisFailedReply(reviewUrl: string): string {
  return [
    "画像の解析に失敗しました。Webの入力画面で下書きを確認するか、手入力してください。",
    reviewUrl,
  ].join("\n");
}
