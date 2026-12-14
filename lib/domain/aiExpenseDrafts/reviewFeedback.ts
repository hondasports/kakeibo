import { formatYen } from "../common/currency";
import type { ReviewableDraftStatus } from "./reviewTypes";

const REVIEW_REASON_LABELS: Record<string, string> = {
  amount_mismatch: "金額・税内訳の確認が必要",
  ambiguous_category: "未分類あり",
  ambiguous_document_type: "書類種別要確認",
  cannot_reconcile_item_amounts: "商品合計とレシート小計が不一致",
  low_confidence: "読み取り内容の信頼度が低い",
  missing_required_field: "必須項目不足",
  multiple_categories: "複数カテゴリの確認",
  normalized_amount_mismatch: "お支払いと商品合計が不一致",
  parse_failed: "解析失敗",
  unresolved_amount_basis: "税込・税抜が未確定",
  unresolved_tax_rate: "税率未確定",
  user_confirmation_required: "内容確認が必要",
};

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

export function getReviewReasonLabel(reason: string): string {
  return REVIEW_REASON_LABELS[reason] ?? "分析結果に確認が必要な項目があります";
}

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
  /** 保存時の自動登録が失敗した理由。ready に残ったときだけ意味を持つ。 */
  autoRegistrationError?: string;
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
      primaryReason ? `確認ポイント：${getReviewReasonLabel(primaryReason)}` : undefined,
      subject,
    ]
      .filter(Boolean)
      .join("\n");
  }

  // 保存と同時に自動登録まで進んだ場合は、手動登録が残っているかのような文言にしない。
  if (args.status === "registered") {
    return ["保存しました。支出に登録しました。", subject].join("\n");
  }

  // 自動登録が失敗して ready に残った場合は失敗を伝える。詳しい理由は一覧カードに出す。
  if (args.autoRegistrationError) {
    return ["保存しました。自動登録できませんでした。", subject].join("\n");
  }

  return ["保存しました。登録できます。", subject].join("\n");
}
