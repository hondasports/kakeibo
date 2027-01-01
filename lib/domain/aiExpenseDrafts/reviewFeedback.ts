import { formatYen } from "../common/currency";
import { getReviewReasonBriefLabel } from "./reviewReasonLabels";
import type { ReviewableDraftStatus } from "./reviewTypes";

const REVIEW_REASON_PRIORITY = [
  "amount_mismatch",
  "normalized_amount_mismatch",
  "ambiguous_category",
  "missing_required_field",
  "unresolved_tax_rate",
  "unresolved_amount_basis",
  "cannot_reconcile_item_amounts",
  "ambiguous_document_type",
  "low_confidence",
  "multiple_categories",
  "user_confirmation_required",
  "parse_failed",
];

export function getPrimaryReviewReason(reasons: string[]): string | undefined {
  return [...reasons].sort((left, right) => {
    const leftIndex = REVIEW_REASON_PRIORITY.indexOf(left);
    const rightIndex = REVIEW_REASON_PRIORITY.indexOf(right);
    return (
      (leftIndex === -1 ? Number.MAX_SAFE_INTEGER : leftIndex) -
      (rightIndex === -1 ? Number.MAX_SAFE_INTEGER : rightIndex)
    );
  })[0];
}

export function formatReviewSaveMessage(args: {
  status: ReviewableDraftStatus;
  reviewReasons: string[];
  shopName?: string;
  amountYen?: number;
  categoryName?: string;
}): string {
  const subject = [
    args.shopName?.trim() || "レシート",
    args.amountYen !== undefined ? formatYen(args.amountYen) : "金額未設定",
    args.categoryName || "カテゴリ未設定",
  ].join("・");

  if (args.status === "needs_review") {
    const primaryReason = getPrimaryReviewReason(args.reviewReasons);
    return [
      "保存しました。確認待ちに残っています。",
      primaryReason ? `確認ポイント：${getReviewReasonBriefLabel(primaryReason)}` : undefined,
      subject,
    ]
      .filter(Boolean)
      .join("\n");
  }

  return ["保存しました。登録できます。", subject].join("\n");
}
