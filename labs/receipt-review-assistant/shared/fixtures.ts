import type { ReceiptReviewDraft } from "./index";

const base: ReceiptReviewDraft = {
  revision: 4,
  documentType: "receipt",
  shopName: "架空ストア",
  date: "2026-04-12",
  amountYen: 1200,
  categoryId: "food",
  registrationMode: "detailed",
  confidence: { documentType: 0.99, shopName: 0.98, date: 0.99, amountYen: 0.99, categoryId: 0.99 },
  warnings: [],
  reviewReasons: [],
  items: [{ id: "item-milk", itemName: "牛乳", amountYen: 1200, categoryId: "food" }],
};

export const receiptReviewFixtures: Record<string, ReceiptReviewDraft> = {
  ready: base,
  lowConfidence: {
    ...base,
    confidence: { ...base.confidence, shopName: 0.2 },
    reviewReasons: ["low_confidence"],
  } satisfies ReceiptReviewDraft,
  userConfirmation: {
    ...base,
    reviewReasons: ["user_confirmation_required"],
  } satisfies ReceiptReviewDraft,
  categoryReview: {
    ...base,
    shopName: undefined,
    amountYen: 1800,
    items: [
      { id: "milk-01", itemName: "牛乳", amountYen: 980, categoryId: "food" },
      { id: "detergent-02", itemName: "洗剤", amountYen: 520 },
      { id: "bread-03", itemName: "パン", amountYen: 290 },
    ],
  },
  includedTax: {
    ...base,
    items: [
      {
        id: "item-tax-included",
        itemName: "弁当",
        amountYen: 1100,
        categoryId: "food",
        amountBasis: "tax_included",
        taxRatePercent: 10,
        taxResolutionStatus: "resolved",
        taxConfirmedFields: ["amountBasis", "taxRatePercent"],
      },
    ],
    amountYen: 1100,
  } satisfies ReceiptReviewDraft,
  excludedTax: {
    ...base,
    items: [
      {
        id: "item-tax-excluded",
        itemName: "弁当",
        amountYen: 1000,
        categoryId: "food",
        amountBasis: "tax_excluded",
        taxRatePercent: 10,
        taxResolutionStatus: "resolved",
        taxConfirmedFields: ["amountBasis", "taxRatePercent"],
      },
    ],
    amountYen: 1100,
  } satisfies ReceiptReviewDraft,
  discount: {
    ...base,
    amountYen: 900,
    items: [
      { id: "item-tea", itemName: "お茶", amountYen: 1000, categoryId: "food" },
      {
        id: "item-discount",
        itemName: "値引き",
        amountYen: -100,
        categoryId: "food",
        lineType: "discount",
        discountTargetItemId: "item-tea",
      },
    ],
  } satisfies ReceiptReviewDraft,
};
