import { formatYen } from "../../../../../lib/domain/common/currency";
import { getPrimaryReviewReason } from "../../../../../lib/domain/aiExpenseDrafts/reviewFeedback";
import type { AiExpenseQueueItem } from "../../../../types/aiExpenseQueue";
import { formatQueueDate } from "./queueDisplayFormatters";

/** 金額・税が保存時に解決済みなら一覧から外す理由（特定の誤りを示さない読み取り確認）。 */
const RESOLVED_HIDDEN_REVIEW_REASONS: ReadonlySet<string> = new Set([
  "low_confidence",
  "user_confirmation_required",
]);

/** ファイル名から画像表示のアクセシブルな文言を組み立てる。 */
export function buildQueueItemImageLabels(fileName?: string) {
  return {
    secondaryLabel: fileName ?? "レシート画像",
    imageAlt: fileName ? `${fileName}のレシート画像` : "レシート画像",
    previewButtonLabel: fileName ? `${fileName}の画像をプレビュー` : "レシート画像をプレビュー",
    previewDialogLabel: fileName ? `${fileName}の画像プレビュー` : "レシート画像のプレビュー",
  };
}

/** 日付と金額を一覧表示用の1行へ結合する。 */
export function buildQueueItemMetadata(item: AiExpenseQueueItem) {
  return [
    item.date ? formatQueueDate(item.date) : undefined,
    item.amountYen !== undefined ? `${formatYen(item.amountYen)}` : undefined,
  ]
    .filter(Boolean)
    .join(" ・ ");
}

/** 明細状態をreview reasonへ重複なく反映し、代表reasonを返す。 */
export function resolveQueueItemReviewReasons(item: AiExpenseQueueItem) {
  const reviewReasons = Array.from(
    new Set([
      ...(item.reviewReasons ?? []),
      ...(item.hasUncategorizedItems ? ["ambiguous_category"] : []),
      ...(item.hasLowConfidenceItems ? ["low_confidence"] : []),
    ]),
  ).filter(
    (reason) => !(item.amountAndTaxResolved === true && RESOLVED_HIDDEN_REVIEW_REASONS.has(reason)),
  );
  return { reviewReasons, primaryReviewReason: getPrimaryReviewReason(reviewReasons) };
}
