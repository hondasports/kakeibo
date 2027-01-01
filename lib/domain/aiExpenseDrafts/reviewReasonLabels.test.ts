import { describe, expect, it } from "vitest";
import { getReviewReasonBriefLabel, getReviewReasonDetailLabel } from "./reviewReasonLabels";

const FALLBACK = "分析結果に確認が必要な項目があります";

describe("確認理由の文言", () => {
  it.each([
    ["amount_mismatch", "金額・税内訳の確認が必要"],
    ["ambiguous_category", "未分類あり"],
    ["ambiguous_document_type", "書類種別要確認"],
    ["cannot_reconcile_item_amounts", "商品合計とレシート小計が不一致"],
    ["low_confidence", "読み取り内容の信頼度が低い"],
    ["missing_required_field", "必須項目不足"],
    ["multiple_categories", "複数カテゴリの確認"],
    ["normalized_amount_mismatch", "お支払いと商品合計が不一致"],
    ["parse_failed", "解析失敗"],
    ["unresolved_amount_basis", "税込・税抜が未確定"],
    ["unresolved_tax_rate", "税率未確定"],
    ["user_confirmation_required", "内容確認が必要"],
    ["item_identity_changed", FALLBACK],
    ["unknown_reason", FALLBACK],
  ])("簡潔な文言: %s", (reason, label) => {
    expect(getReviewReasonBriefLabel(reason)).toBe(label);
  });

  it.each([
    ["item_identity_changed", "商品名・行の種類を変更したため、税率を選び直してください"],
    ["multiple_tax_summaries", "複数の税率があり、明細との対応を特定できませんでした"],
    ["cannot_reconcile_item_amounts", "商品合計とレシート小計が一致しませんでした"],
    ["unresolved_tax_rate", "税率を判定できませんでした"],
    ["unresolved_amount_basis", "税込・税抜を判定できませんでした"],
    ["taxable_amount_mismatch", "商品合計とレシート小計が一致しません"],
    ["normalized_amount_mismatch", "お支払いと商品合計が一致しません"],
    ["amount_mismatch", FALLBACK],
    ["unknown_reason", FALLBACK],
  ])("説明文: %s", (reason, label) => {
    expect(getReviewReasonDetailLabel(reason)).toBe(label);
  });
});
