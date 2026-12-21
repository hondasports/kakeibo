import { describe, expect, it } from "vitest";
import type { ReviewGuidanceItem } from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";
import { getReviewItemsCollapseState } from "./reviewItemsCollapseModel";

const categoryNames = new Map([
  ["food", "食費"],
  ["other", "その他"],
]);

function collapseState({
  categoryIds = ["food", "food"],
  guidance = [],
  amountMatched = true,
  names = categoryNames,
}: {
  categoryIds?: string[];
  guidance?: ReviewGuidanceItem[];
  amountMatched?: boolean;
  names?: Map<string, string>;
} = {}) {
  return getReviewItemsCollapseState({
    items: categoryIds.map((categoryId, index) => ({ id: `item-${index}`, categoryId })),
    guidance,
    categoryNames: names,
    amountMatched,
  });
}

function guidance(overrides: Partial<ReviewGuidanceItem>): ReviewGuidanceItem {
  return {
    id: "issue",
    message: "確認してください",
    target: "item-0",
    required: false,
    ...overrides,
  };
}

describe("getReviewItemsCollapseState", () => {
  it("全行が同じカテゴリで明細向け案内がなく金額一致なら畳める", () => {
    expect(collapseState()).toEqual({ collapsible: true, categoryName: "食費" });
  });

  it("カテゴリが混在するなら畳めない", () => {
    expect(collapseState({ categoryIds: ["food", "other"] }).collapsible).toBe(false);
  });

  it("割引行を含めた全行のカテゴリが同じなら畳める", () => {
    expect(collapseState({ categoryIds: ["food", "food", "food"] })).toEqual({
      collapsible: true,
      categoryName: "食費",
    });
  });

  it("明細ID向けの確認推奨があるなら畳めない", () => {
    expect(collapseState({ guidance: [guidance({ target: "item-1" })] }).collapsible).toBe(false);
  });

  it("明細一覧向けの確認推奨があるなら畳めない", () => {
    expect(collapseState({ guidance: [guidance({ target: "items" })] }).collapsible).toBe(false);
  });

  it("レシート全体の読み取り確認とフォーム項目の案内だけなら畳める", () => {
    expect(
      collapseState({
        guidance: [
          guidance({ target: "items", scope: "receipt" }),
          guidance({ target: "shopName", required: true }),
        ],
      }),
    ).toEqual({ collapsible: true, categoryName: "食費" });
  });

  it("金額が一致していないなら畳めない", () => {
    expect(collapseState({ amountMatched: false }).collapsible).toBe(false);
  });

  it("カテゴリが空または名前を解決できないなら畳めない", () => {
    expect(collapseState({ categoryIds: ["", ""] }).collapsible).toBe(false);
    expect(collapseState({ categoryIds: ["missing", "missing"] }).collapsible).toBe(false);
  });

  it("明細がないなら畳めない", () => {
    expect(collapseState({ categoryIds: [] }).collapsible).toBe(false);
  });
});
