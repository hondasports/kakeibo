import {
  resolveReceiptTotalSource,
  resolveReceiptTotalSupportingCandidates,
} from "./receiptTotalEvidence";
import { hasReceiptTaxMetadata } from "../receipt/tax/draftTaxMapping";
import { resolveReceiptTaxCorrections } from "./receiptDataContract";
import type { ReceiptLineClassification } from "../receipt/observations";
import { reinterpretDraftTax } from "../receipt/tax/reinterpretDraftTax";
import type { DraftItemTaxFields } from "../receipt/tax/draftTaxMapping";
import type { ExtractedTaxSummary } from "../receipt/tax/types";
import type { AiExpenseDraft, ReviewItemValues } from "./reviewTypes";

function toExtractedTaxSummaries(
  taxSummaries: NonNullable<AiExpenseDraft["taxSummaries"]>,
): ExtractedTaxSummary[] {
  return taxSummaries.map((summary) => ({
    ...summary,
    confidence: {},
  }));
}

function reviewItemToDraftFields(item: ReviewItemValues): DraftItemTaxFields {
  const printedAmountYen =
    item.printedAmountYen ?? (item.amountYen.trim() === "" ? Number.NaN : Number(item.amountYen));

  return {
    itemName: item.itemName,
    lineType: item.lineType,
    printedAmountYen,
    amountBasis: item.amountBasis,
    taxRatePercent: item.taxRatePercent,
    markers: item.markers,
    taxMarker: item.taxMarker,
    allocatedTaxYen: item.allocatedTaxYen,
    taxAllocationStatus: item.taxAllocationStatus,
    normalizedAmountYen: item.normalizedAmountYen,
    quantity: item.quantity,
    unitPriceYen: item.unitPriceYen,
    warnings: item.warnings,
    taxResolutionStatus: item.taxResolutionStatus,
    taxResolutionSource: item.taxResolutionSource,
    taxReviewReasons: item.taxReviewReasons,
    taxConfirmedFields: item.taxConfirmedFields,
  };
}

type ReviewTaxPreviewArgs = {
  receiptLineClassifications?: ReceiptLineClassification[];
  rawObservation?: AiExpenseDraft["rawObservation"];
  receiptUserOverride?: AiExpenseDraft["receiptUserOverride"];
  paidTotalYen?: number;
  receiptTotalResolution?: AiExpenseDraft["receiptTotalResolution"];
  taxSummaries?: AiExpenseDraft["taxSummaries"];
  sourceTaxSummaries?: AiExpenseDraft["taxSummaries"];
  markerDefinitions?: AiExpenseDraft["markerDefinitions"];
};

/** 税プレビューの証拠欄として draft から取り出すフィールドの最小形状。AiExpenseDraft と Convex Doc の両方を受けられる。 */
type ReviewTaxEvidenceSource = Pick<
  AiExpenseDraft,
  | "taxSummaries"
  | "receiptInterpretation"
  | "markerDefinitions"
  | "rawObservation"
  | "receiptTotalResolution"
  | "receiptUserOverride"
>;

/** buildReviewTaxPreview へ渡す証拠欄。支払額は呼び出し側が合成する。 */
type ReviewTaxEvidence = Pick<
  ReviewTaxPreviewArgs,
  | "taxSummaries"
  | "sourceTaxSummaries"
  | "markerDefinitions"
  | "rawObservation"
  | "receiptLineClassifications"
  | "receiptTotalResolution"
  | "receiptUserOverride"
>;

export function buildReviewTaxEvidence(
  draft: ReviewTaxEvidenceSource | null | undefined,
): ReviewTaxEvidence {
  return {
    taxSummaries: draft?.taxSummaries,
    sourceTaxSummaries: draft?.receiptInterpretation?.values.taxSummaries,
    markerDefinitions: draft?.markerDefinitions,
    rawObservation: draft?.rawObservation,
    receiptLineClassifications: draft?.receiptInterpretation?.values.receiptLineClassifications,
    receiptTotalResolution: draft?.receiptTotalResolution,
    receiptUserOverride: draft?.receiptUserOverride,
  };
}

/** reinterpretDraftTax へ渡す証拠入力を組み立てる。 */
function buildReinterpretInput(
  items: ReviewItemValues[],
  args: ReviewTaxPreviewArgs,
  paidTotalYen: number,
) {
  const sourceSummaries = toExtractedTaxSummaries(args.taxSummaries ?? []);
  return {
    useCalculatedRegistrationAmounts: true,
    itemLinks: items,
    amountYen: paidTotalYen,
    receiptTotalSource: resolveReceiptTotalSource({
      amountYen: paidTotalYen,
      receiptTotalResolution: args.receiptTotalResolution,
    }),
    receiptTotalSupportingCandidates: resolveReceiptTotalSupportingCandidates(args),
    correctedTaxSummaries: resolveReceiptTaxCorrections(
      args.receiptUserOverride,
      args.sourceTaxSummaries ? toExtractedTaxSummaries(args.sourceTaxSummaries) : undefined,
    ),
    items: items.map(reviewItemToDraftFields),
    taxSummaries: sourceSummaries,
    sourceTaxSummaries: args.sourceTaxSummaries
      ? toExtractedTaxSummaries(args.sourceTaxSummaries)
      : undefined,
    markerDefinitions: args.markerDefinitions,
    receiptLineClassifications: args.receiptLineClassifications,
    rawObservationLines:
      args.rawObservation?.source === "ai_ocr" ? args.rawObservation.lines : undefined,
  };
}

/** 再解釈した税フィールドを明細へ反映する。 */
function applyItemFieldsToPreviewItems(
  items: ReviewItemValues[],
  itemFields: ReturnType<typeof reinterpretDraftTax>["itemFields"],
): ReviewItemValues[] {
  return items.map((item, index) => {
    const fields = itemFields[index];
    if (!fields) {
      return item;
    }
    return {
      ...item,
      printedAmountYen: fields.printedAmountYen,
      amountBasis: fields.amountBasis,
      taxRatePercent: fields.taxRatePercent,
      allocatedTaxYen: fields.allocatedTaxYen,
      taxAllocationStatus: fields.taxAllocationStatus,
      normalizedAmountYen: fields.normalizedAmountYen,
      taxResolutionStatus: fields.taxResolutionStatus,
      taxResolutionSource: fields.taxResolutionSource,
      taxReviewReasons: fields.taxReviewReasons,
      taxConfirmedFields: fields.taxConfirmedFields,
      warnings: fields.warnings,
    };
  });
}

export function buildReviewTaxPreview(
  items: ReviewItemValues[],
  args: ReviewTaxPreviewArgs,
): {
  items: ReviewItemValues[];
  taxSummaries: NonNullable<AiExpenseDraft["taxSummaries"]>;
  receiptTotalConflict: boolean;
} {
  const unchanged = {
    items,
    taxSummaries: args.taxSummaries ?? [],
    receiptTotalConflict: false,
  };
  const paidTotalYen = args.paidTotalYen;
  if (paidTotalYen === undefined || !Number.isFinite(paidTotalYen) || paidTotalYen < 1) {
    return unchanged;
  }
  if (!hasReceiptTaxMetadata(args, items)) {
    return unchanged;
  }

  const { itemFields, interpretation, receiptTotalConflict } = reinterpretDraftTax(
    buildReinterpretInput(items, args, paidTotalYen),
  );

  const previewItems = applyItemFieldsToPreviewItems(items, itemFields);

  const taxSummaries = interpretation.taxSummaries;
  return { items: previewItems, taxSummaries, receiptTotalConflict };
}

export function applyReviewItemsTaxPreview(
  items: ReviewItemValues[],
  args: ReviewTaxPreviewArgs,
): ReviewItemValues[] {
  return buildReviewTaxPreview(items, args).items;
}
