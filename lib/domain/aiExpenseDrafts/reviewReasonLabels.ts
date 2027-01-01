/**
 * 確認理由キーごとの文言の正本。
 * brief は chip や保存メッセージに出す簡潔な文言、detail は明細の税表示に出す説明文。
 * 用途が違うため同じキーでも文言は別で、片方だけを持つキーもある。
 */
const REVIEW_REASON_TEXTS: Record<string, { brief?: string; detail?: string }> = {
  amount_mismatch: { brief: "金額・税内訳の確認が必要" },
  ambiguous_category: { brief: "未分類あり" },
  ambiguous_document_type: { brief: "書類種別要確認" },
  cannot_reconcile_item_amounts: {
    brief: "商品合計とレシート小計が不一致",
    detail: "商品合計とレシート小計が一致しませんでした",
  },
  item_identity_changed: {
    detail: "商品名・行の種類を変更したため、税率を選び直してください",
  },
  low_confidence: { brief: "読み取り内容の信頼度が低い" },
  missing_required_field: { brief: "必須項目不足" },
  multiple_categories: { brief: "複数カテゴリの確認" },
  multiple_tax_summaries: {
    detail: "複数の税率があり、明細との対応を特定できませんでした",
  },
  normalized_amount_mismatch: {
    brief: "お支払いと商品合計が不一致",
    detail: "お支払いと商品合計が一致しません",
  },
  parse_failed: { brief: "解析失敗" },
  taxable_amount_mismatch: { detail: "商品合計とレシート小計が一致しません" },
  unresolved_amount_basis: {
    brief: "税込・税抜が未確定",
    detail: "税込・税抜を判定できませんでした",
  },
  unresolved_tax_rate: { brief: "税率未確定", detail: "税率を判定できませんでした" },
  user_confirmation_required: { brief: "内容確認が必要" },
};

const REVIEW_REASON_FALLBACK = "分析結果に確認が必要な項目があります";

export function getReviewReasonBriefLabel(reason: string): string {
  return REVIEW_REASON_TEXTS[reason]?.brief ?? REVIEW_REASON_FALLBACK;
}

export function getReviewReasonDetailLabel(reason: string): string {
  return REVIEW_REASON_TEXTS[reason]?.detail ?? REVIEW_REASON_FALLBACK;
}
