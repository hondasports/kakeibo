import { describe, expect, it } from "vitest";
import { interpretReceiptTax } from "./interpretReceiptTax";
import type { ExtractedReceiptItem, ExtractedTaxSummary } from "./types";
import { getTaxWarningMessage, isTaxInterpretationWarning } from "./warnings";

const UNRESOLVED_TAX_RATE_MESSAGE = "税率が未確定の明細があります。";
const UNRESOLVED_AMOUNT_BASIS_MESSAGE = "税込・税抜が未確定の明細があります。";

const unresolvedItem = (printedAmountYen: number): ExtractedReceiptItem => ({
  itemName: "item",
  printedAmountYen,
  taxRatePercent: null,
  amountBasis: "unknown",
  markers: [],
  warnings: [],
});

const summary = (
  taxRatePercent: 8 | 10,
  taxableAmountYen: number,
  taxYen: number,
  taxableAmountBasis: "tax_included" | "tax_excluded" = "tax_included",
): ExtractedTaxSummary => ({
  taxRatePercent,
  taxMode: taxableAmountBasis === "tax_excluded" ? "external" : "included",
  taxableAmountYen,
  taxableAmountBasis,
  taxYen,
  roundingMethod: "unknown",
  confidence: {},
  warnings: [],
});

function interpret(
  items: ExtractedReceiptItem[],
  taxSummaries: ExtractedTaxSummary[],
  amountYen = items.reduce((sum, value) => sum + value.printedAmountYen, 0),
) {
  return interpretReceiptTax({
    amountYen,
    receiptTotalSource: "explicit_label",
    receiptTotalConfidence: 0.99,
    items,
    taxSummaries,
  });
}

describe("getTaxWarningMessage", () => {
  it("明細ごとに生成される unresolved_*:items[N] は具体的な文言になる", () => {
    const result = interpret([unresolvedItem(100)], []);

    expect(result.warnings.filter((warning) => warning.startsWith("unresolved_"))).toEqual([
      "unresolved_tax_rate:items[0]",
      "unresolved_amount_basis:items[0]",
    ]);
    expect(
      result.warnings
        .filter((warning) => warning.startsWith("unresolved_"))
        .map(getTaxWarningMessage),
    ).toEqual([UNRESOLVED_TAX_RATE_MESSAGE, UNRESOLVED_AMOUNT_BASIS_MESSAGE]);
  });

  it("明細が持つ接尾辞なしの unresolved_* も具体的な文言になる", () => {
    const result = interpret([unresolvedItem(100)], []);

    expect(result.items[0].warnings).toEqual(["unresolved_tax_rate", "unresolved_amount_basis"]);
    expect(result.items[0].warnings.map(getTaxWarningMessage)).toEqual([
      UNRESOLVED_TAX_RATE_MESSAGE,
      UNRESOLVED_AMOUNT_BASIS_MESSAGE,
    ]);
  });

  it("税率別集計に対応する明細が無い警告は具体的な文言になる", () => {
    const result = interpret(
      [unresolvedItem(300), unresolvedItem(300), unresolvedItem(400)],
      [summary(8, 500, 0), summary(10, 500, 0)],
    );

    expect(result.warnings).toContain("missing_tax_items:8");
    expect(result.warnings.map(getTaxWarningMessage)).toContain(
      "税率別集計に対応する明細がありません。",
    );
  });

  it("税率別の対象額が合わない警告は具体的な文言になる", () => {
    const resolved: ExtractedReceiptItem = {
      ...unresolvedItem(100),
      taxRatePercent: 8,
      amountBasis: "tax_included",
    };
    const result = interpret([resolved], [summary(8, 100, 8, "tax_excluded")], 108);

    expect(result.warnings).toContain("taxable_amount_mismatch:8");
    expect(result.warnings.map(getTaxWarningMessage)).toContain(
      "読み取った商品の合計とレシート小計が一致しません。",
    );
  });

  it("支払合計との不一致は具体的な文言になる", () => {
    const result = interpret([unresolvedItem(100)], [], 999);

    expect(result.warnings).toContain("normalized_amount_mismatch");
    expect(result.warnings.map(getTaxWarningMessage)).toContain(
      "お支払いと読み取った商品の合計が一致しません。",
    );
  });

  it.each([
    ["unknown_tax_rate:items[0]", UNRESOLVED_TAX_RATE_MESSAGE],
    ["unknown_amount_basis:items[0]", UNRESOLVED_AMOUNT_BASIS_MESSAGE],
    ["negative_amount_line_type_uncertain", "負の金額の行種別を確認してください。"],
    [
      "negative_amount_on_product_line",
      "通常商品に負の金額が付いています。行種別を確認してください。",
    ],
  ] as const)("保存済みの %s は具体的な文言になる", (warning, expected) => {
    expect(getTaxWarningMessage(warning)).toBe(expected);
  });

  it.each([
    ["some_unknown_key", "金額を確認してください。"],
    ["unresolved_something_else:items[0]", "金額を確認してください。"],
    ["constructor", "金額を確認してください。"],
    ["free form text", "free form text"],
  ] as const)("未知の %s は汎用の文言になる", (warning, expected) => {
    expect(getTaxWarningMessage(warning)).toBe(expected);
  });
});

describe("isTaxInterpretationWarning", () => {
  it("生成側の warning をすべて税interpretationの warning とみなす", () => {
    const duplicate = summary(8, 100, 7);
    const generated = [
      ...interpret([unresolvedItem(100)], []).warnings,
      ...interpret([unresolvedItem(100)], [duplicate, duplicate]).warnings,
      ...interpret([unresolvedItem(100)], [duplicate, { ...duplicate, taxYen: 1 }]).warnings,
      ...interpret([unresolvedItem(100)], [], 999).warnings,
    ];

    expect(generated.length).toBeGreaterThan(0);
    expect(generated.filter((warning) => !isTaxInterpretationWarning(warning))).toEqual([]);
  });

  it("OCR由来の一般的な注意は含めない", () => {
    expect(isTaxInterpretationWarning("negative_amount_line_type_uncertain")).toBe(false);
  });
});
