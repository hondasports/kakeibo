import type { ExtractedReceiptItem, ExtractedTaxSummary, ReceiptTaxInput } from "../types";

export function createReceiptTaxItem(
  overrides: Partial<ExtractedReceiptItem> = {},
): ExtractedReceiptItem {
  return {
    itemName: "item",
    printedAmountYen: 100,
    amountBasis: "unknown",
    taxRatePercent: null,
    markers: [],
    taxMarker: undefined,
    categoryName: undefined,
    quantity: 1,
    unitPriceYen: undefined,
    warnings: [],
    ...overrides,
  };
}

export function createReceiptTaxSummary(
  overrides: Partial<ExtractedTaxSummary> = {},
): ExtractedTaxSummary {
  return {
    taxRatePercent: 10,
    taxMode: "included",
    taxableAmountYen: 100,
    taxableAmountBasis: "tax_included",
    taxYen: 10,
    taxIncludedAmountYen: 100,
    roundingMethod: "unknown",
    confidence: {},
    warnings: [],
    ...overrides,
  };
}

export function createReceiptTaxInput(overrides: Partial<ReceiptTaxInput> = {}): ReceiptTaxInput {
  return {
    amountYen: 100,
    items: [createReceiptTaxItem()],
    taxSummaries: [createReceiptTaxSummary()],
    markerDefinitions: [],
    ...overrides,
  };
}
