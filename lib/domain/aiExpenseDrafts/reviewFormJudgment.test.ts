import { buildReplacementDraftItemFields } from "./reviewItemReplace";
import { judgeDraftAmountAndTax } from "./draftAmountTaxJudgment";
import { describe, expect, it } from "vitest";
import { judgeReviewFormAmountAndTax } from "./reviewFormJudgment";
import type { ReviewFormValues, ReviewItemValues } from "./reviewTypes";

const form: ReviewFormValues = {
  documentType: "receipt",
  shopName: "店",
  date: "2026-11-01",
  amountYen: "90",
  categoryId: "food",
  registrationMode: "detailed",
};
const items: ReviewItemValues[] = [
  { id: "a", itemName: "商品", lineType: "item", amountYen: "100", categoryId: "food" },
  {
    id: "b",
    itemName: "特売",
    lineType: "discount",
    amountYen: "-10",
    categoryId: "food",
    discountTargetItemId: "a",
  },
];
describe("確認画面のフォームから正本への変換", () => {
  it("送信するカテゴリ・対象で一致を判定する", () => {
    const result = judgeReviewFormAmountAndTax(
      { documentType: "receipt", reviewReasons: [] },
      form,
      items,
    );
    expect(result.status).toBe("resolved");
    expect(result.checks.amount.status).toBe("matched");
  });
  it("金額を編集中に空にすると古い値で一致させない", () => {
    const edited = items.map((item, index) =>
      index === 0
        ? { ...item, amountYen: "", printedAmountYen: 100, normalizedAmountYen: 100 }
        : item,
    );
    expect(
      judgeReviewFormAmountAndTax({ documentType: "receipt", reviewReasons: [] }, form, edited)
        .status,
    ).toBe("unresolved");
  });
});

it("保存済み明細の印字額と編集額を置換時と同じ方法で判定する", () => {
  const saved = {
    _id: "saved",
    itemName: "商品",
    amountYen: 110,
    printedAmountYen: 100,
    normalizedAmountYen: 110,
    amountBasis: "tax_included" as const,
    taxRatePercent: 10 as const,
    taxResolutionStatus: "resolved" as const,
    taxResolutionSource: "item_explicit" as const,
    categoryId: "food",
  };
  const draft = { documentType: "receipt" as const, reviewReasons: [], items: [saved] };
  const formWithTotal = { ...form, amountYen: "110" };
  const row = {
    ...items[0],
    id: "saved",
    persistedItemId: "saved",
    amountYen: "110",
    printedAmountYen: 110,
    normalizedAmountYen: 110,
  };
  const replacement = buildReplacementDraftItemFields({
    groupId: "g",
    draftId: "d",
    now: 1,
    previous: { ...saved, groupId: "g", draftId: "d", confidence: {}, createdAt: 1, updatedAt: 1 },
    item: {
      itemId: "saved",
      itemName: "商品",
      lineType: "item",
      amountYen: 110,
      categoryId: "food",
    },
  });
  expect(replacement.success).toBe(true);
  if (!replacement.success) return;
  const server = judgeDraftAmountAndTax(
    {
      ...draft,
      amountYen: 110,
      categoryId: "food",
      items: [{ ...replacement.fields, _id: "saved" }],
    },
    { inputKind: "form" },
  );
  expect(judgeReviewFormAmountAndTax(draft, formWithTotal, [row])).toEqual(server);
});

it("追加行の税確認を金額・税判定へ反映する", () => {
  const result = judgeReviewFormAmountAndTax(
    {
      documentType: "receipt",
      reviewReasons: [],
      items: [],
      taxSummaries: [
        {
          taxRatePercent: 10,
          taxMode: "external",
          taxableAmountYen: 100,
          taxableAmountBasis: "tax_excluded",
          taxYen: 10,
          roundingMethod: "round",
          status: "verified",
          warnings: [],
        },
      ],
    },
    { ...form, amountYen: "110" },
    [
      {
        id: "new-item",
        itemName: "追加商品",
        amountYen: "100",
        categoryId: "food",
        confirmedTaxRatePercent: 10,
        confirmedAmountBasis: "tax_excluded",
      },
    ],
  );

  expect(result.status).toBe("resolved");
  expect(result.checks.amount.status).toBe("matched");
});
