import { describe, expect, it } from "vitest";
import { buildAmountCheck } from "./reviewAmountChecks";
import { REVIEW_BLOCKER_REASONS } from "./reviewCheckUtils";
import { buildTaxRateCheck } from "./reviewTaxChecks";
import { resolvedItem, summary } from "./reviewChecksTestHelpers";

describe("REVIEW_BLOCKER_REASONS", () => {
  it("画面に出る共通の理由文言", () => {
    expect(REVIEW_BLOCKER_REASONS).toEqual({
      missingItems: "比較対象の明細がありません",
      missingAmount: "明細金額が未確定です",
      basisConflict: "商品の税込／税抜設定が、レシートの税内訳と一致していません",
    });
  });

  it("金額確認と税率別集計は同じ理由文言を返す", () => {
    const blankItem = resolvedItem({ amountYen: "" });
    const taxRate = buildTaxRateCheck({ items: [blankItem], taxSummaries: [summary()] });

    expect(buildAmountCheck({ items: [], paidTotalYen: 100 }).reason).toBe(
      REVIEW_BLOCKER_REASONS.missingItems,
    );
    expect(buildAmountCheck({ items: [blankItem], paidTotalYen: 100 }).reason).toBe(
      REVIEW_BLOCKER_REASONS.missingAmount,
    );
    expect(taxRate.rows.map((row) => row.reason)).toContain(REVIEW_BLOCKER_REASONS.missingAmount);
  });
});
