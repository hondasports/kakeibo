/**
 * 税関連 warning キーの生成・判定・ユーザー向け文言の正本。
 * キーは下書きの `warnings` に保存されるため、生成する文字列を変えない。
 */

const UNRESOLVED_TAX_RATE = "unresolved_tax_rate";
const UNRESOLVED_AMOUNT_BASIS = "unresolved_amount_basis";
const MISSING_TAX_ITEMS = "missing_tax_items";
const TAXABLE_AMOUNT_MISMATCH = "taxable_amount_mismatch";
const DUPLICATE_TAX_SUMMARY = "duplicate_tax_summary";
const CONFLICTING_TAX_SUMMARY = "conflicting_tax_summary";

export const NORMALIZED_AMOUNT_MISMATCH_WARNING = "normalized_amount_mismatch";
export const AMBIGUOUS_RECEIPT_TOTAL_WARNING = "ambiguous_receipt_total";
export const NEGATIVE_AMOUNT_LINE_TYPE_UNCERTAIN_WARNING = "negative_amount_line_type_uncertain";
export const NEGATIVE_AMOUNT_ON_PRODUCT_LINE_WARNING = "negative_amount_on_product_line";

/** 明細番号があれば `:items[N]` 付き、なければ接尾辞なしのキーを返す。 */
function itemWarning(key: string, itemIndex?: number): string {
  return itemIndex === undefined ? key : `${key}:items[${itemIndex}]`;
}

export function unresolvedTaxRateWarning(itemIndex?: number): string {
  return itemWarning(UNRESOLVED_TAX_RATE, itemIndex);
}

export function unresolvedAmountBasisWarning(itemIndex?: number): string {
  return itemWarning(UNRESOLVED_AMOUNT_BASIS, itemIndex);
}

export function missingTaxItemsWarning(taxRatePercent: number): string {
  return `${MISSING_TAX_ITEMS}:${taxRatePercent}`;
}

export function taxableAmountMismatchWarning(taxRatePercent: number): string {
  return `${TAXABLE_AMOUNT_MISMATCH}:${taxRatePercent}`;
}

export function duplicateTaxSummaryWarning(taxRatePercent: number): string {
  return `${DUPLICATE_TAX_SUMMARY}:${taxRatePercent}`;
}

export function conflictingTaxSummaryWarning(taxRatePercent: number): string {
  return `${CONFLICTING_TAX_SUMMARY}:${taxRatePercent}`;
}

/** 税率の再判定前に消す、接尾辞なしの未確定 warning か。 */
export function isBareUnresolvedItemWarning(warning: string): boolean {
  return warning === UNRESOLVED_TAX_RATE || warning === UNRESOLVED_AMOUNT_BASIS;
}

/** 税interpretationが生成する warning か。OCR由来の一般的な注意は含まない。 */
export function isTaxInterpretationWarning(warning: string): boolean {
  return (
    warning.startsWith("unresolved_") ||
    warning.startsWith(`${MISSING_TAX_ITEMS}:`) ||
    warning === NORMALIZED_AMOUNT_MISMATCH_WARNING ||
    warning === AMBIGUOUS_RECEIPT_TOTAL_WARNING ||
    warning.startsWith(`${TAXABLE_AMOUNT_MISMATCH}:`) ||
    warning.startsWith(`${DUPLICATE_TAX_SUMMARY}:`) ||
    warning.startsWith(`${CONFLICTING_TAX_SUMMARY}:`)
  );
}

const UNRESOLVED_TAX_RATE_MESSAGE = "税率が未確定の明細があります。";
const UNRESOLVED_AMOUNT_BASIS_MESSAGE = "税込・税抜が未確定の明細があります。";

const TAX_WARNING_MESSAGES = new Map<string, string>([
  [UNRESOLVED_TAX_RATE, UNRESOLVED_TAX_RATE_MESSAGE],
  [UNRESOLVED_AMOUNT_BASIS, UNRESOLVED_AMOUNT_BASIS_MESSAGE],
  // 旧実装が生成した unknown_* が保存済みデータに残っている可能性を否定できないため写像を残す。
  ["unknown_tax_rate", UNRESOLVED_TAX_RATE_MESSAGE],
  ["unknown_amount_basis", UNRESOLVED_AMOUNT_BASIS_MESSAGE],
  [TAXABLE_AMOUNT_MISMATCH, "読み取った商品の合計とレシート小計が一致しません。"],
  [MISSING_TAX_ITEMS, "税率別集計に対応する明細がありません。"],
  [NORMALIZED_AMOUNT_MISMATCH_WARNING, "お支払いと読み取った商品の合計が一致しません。"],
  [NEGATIVE_AMOUNT_LINE_TYPE_UNCERTAIN_WARNING, "負の金額の行種別を確認してください。"],
  [
    NEGATIVE_AMOUNT_ON_PRODUCT_LINE_WARNING,
    "通常商品に負の金額が付いています。行種別を確認してください。",
  ],
]);

/** `key:suffix` 形式の warning から key を取り出す。 */
function warningKey(warning: string): string {
  const separator = warning.indexOf(":");
  return separator === -1 ? warning : warning.slice(0, separator);
}

/** 税関連 warning をユーザー向けメッセージに変換する。 */
export function getTaxWarningMessage(warning: string): string {
  return (
    TAX_WARNING_MESSAGES.get(warningKey(warning)) ??
    (/^[a-z][a-z0-9_]*(?::.*)?$/.test(warning) ? "金額を確認してください。" : warning)
  );
}
