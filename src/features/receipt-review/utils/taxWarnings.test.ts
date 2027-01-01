import { describe, expect, it } from "vitest";
import { interpretReceiptTax } from "../../../../lib/domain/receipt/tax/interpretReceiptTax";
import { formatTaxWarnings } from "./taxWarnings";

const unresolvedItem = (printedAmountYen: number) => ({
  itemName: "item",
  printedAmountYen,
  taxRatePercent: null,
  amountBasis: "unknown" as const,
  markers: [],
  warnings: [],
});

describe("formatTaxWarnings", () => {
  it("生成側の unresolved_* を具体的な文言で件数付きにまとめる", () => {
    const result = interpretReceiptTax({
      amountYen: 300,
      receiptTotalSource: "explicit_label",
      receiptTotalConfidence: 0.99,
      items: [unresolvedItem(100), unresolvedItem(200)],
      taxSummaries: [],
    });

    expect(formatTaxWarnings(result.warnings)).toBe(
      "税率が未確定の明細があります。（2件） / 税込・税抜が未確定の明細があります。（2件）",
    );
  });

  it("種類の違う警告は件数を分けて並べる", () => {
    expect(
      formatTaxWarnings([
        "unresolved_amount_basis:items[0]",
        "unresolved_amount_basis:items[1]",
        "missing_tax_items:8",
        "normalized_amount_mismatch",
      ]),
    ).toBe(
      "税込・税抜が未確定の明細があります。（2件） / 税率別集計に対応する明細がありません。 / お支払いと読み取った商品の合計が一致しません。",
    );
  });
});
