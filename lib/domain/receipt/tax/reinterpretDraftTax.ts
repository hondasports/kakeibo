import {
  draftItemToExtractedReceiptItem,
  interpretedItemToDraftFields,
  type DraftItemTaxFields,
} from "./draftTaxMapping";
import { interpretReceiptTax } from "./interpretReceiptTax";
import type {
  AmountBasis,
  ExtractedReceiptItem,
  ExtractedTaxSummary,
  ReceiptMarkerDefinition,
  ReceiptTaxInput,
  ReceiptTotalSource,
  ReceiptTaxInterpretation,
  TaxRatePercent,
} from "./types";
import {
  resolveObservationAmounts,
  type ReceiptLineClassification,
  type ReceiptRawObservationLine,
} from "../observations";
import { ITEM_IDENTITY_CHANGED, getItemTaxConfirmedFields } from "./itemTaxConfirmation";
import { analyzeReceiptTaxSummaries, deriveReceiptTaxSummaries } from "./deriveReceiptTaxSummaries";
import { normalizeTaxSummary } from "./taxSummaryConsistency";
import { taxSummaryEvidenceLines } from "./summaryEvidence";
import {
  calculateReceiptRegistrationItems,
  type DraftItemTaxLink,
} from "./calculateReceiptRegistrationItems";
import { splitCombinedSummaryLines } from "./combinedSummaryLines";

export type DraftTaxOverride = {
  itemIndex: number;
  taxRatePercent?: TaxRatePercent | null;
  amountBasis?: AmountBasis;
};

export type BulkUnresolvedTaxOverride = {
  taxRatePercent: TaxRatePercent;
  amountBasis: AmountBasis;
};

export type ReinterpretDraftTaxInput = {
  amountYen: number;
  receiptTotalSource?: ReceiptTotalSource;
  receiptTotalConfidence?: number;
  receiptTotalSupportingCandidates?: ReceiptTaxInput["receiptTotalSupportingCandidates"];
  items: DraftItemTaxFields[];
  taxSummaries: ExtractedTaxSummary[];
  sourceTaxSummaries?: ExtractedTaxSummary[];
  correctedTaxSummaries?: ExtractedTaxSummary[];
  markerDefinitions?: ReceiptMarkerDefinition[];
  rawObservationLines?: ReceiptRawObservationLine[];
  receiptLineClassifications?: ReceiptLineClassification[];
  override?: DraftTaxOverride;
  bulkUnresolvedOverride?: BulkUnresolvedTaxOverride;
  useCalculatedRegistrationAmounts?: boolean;
  itemLinks?: readonly DraftItemTaxLink[];
};

type ReinterpretDraftTaxResult = {
  interpretation: ReceiptTaxInterpretation;
  receiptTotalConflict: boolean;
  itemFields: (ReturnType<typeof interpretedItemToDraftFields> &
    Pick<DraftItemTaxFields, "taxConfirmedFields">)[];
};

function shouldApplyBulkOverride(
  item: DraftItemTaxFields,
  extracted: ReturnType<typeof draftItemToExtractedReceiptItem>,
): boolean {
  if (item.taxResolutionStatus === "resolved") {
    return false;
  }
  if (item.taxResolutionStatus === "unresolved") {
    return true;
  }
  return extracted.amountBasis === "unknown" && extracted.taxRatePercent === null;
}

function hasPrintedSummaryAmounts(
  summary: ExtractedTaxSummary,
  normalizedSources: ExtractedTaxSummary[],
  input: ReinterpretDraftTaxInput,
  lines: ReturnType<typeof resolveObservationAmounts>,
  requireTaxAmount = true,
): boolean {
  const options = {
    singleSummary: normalizedSources.length === 1,
    classifications: input.receiptLineClassifications,
  };
  return (
    taxSummaryEvidenceLines(lines, summary.taxRatePercent, "target", options).some(
      (line) => line.amountYen === summary.taxableAmountYen,
    ) &&
    (!requireTaxAmount ||
      taxSummaryEvidenceLines(lines, summary.taxRatePercent, "tax", options).some(
        (line) => line.amountYen === summary.taxYen,
      ))
  );
}

/** 照合済みサマリが一意な明細へ価格区分を適用した候補を組み立てる。 */
function buildReconciledBasisCandidates(
  items: ExtractedReceiptItem[],
  normalizedSources: ExtractedTaxSummary[],
  input: ReinterpretDraftTaxInput,
): ExtractedReceiptItem[] {
  return items.map((item, index) => {
    if (
      item.amountBasis !== "unknown" ||
      getItemTaxConfirmedFields(input.items[index]).includes("amountBasis") ||
      (input.override?.itemIndex === index && input.override.amountBasis !== undefined)
    )
      return item;
    const matching = normalizedSources.filter(
      (summary) =>
        summary.taxRatePercent === item.taxRatePercent &&
        summary.status === "verified" &&
        summary.reasons?.some(
          (reason) => reason === "reconciled_to_external" || reason === "reconciled_to_included",
        ),
    );
    if (matching.length !== 1) return item;
    return { ...item, amountBasis: matching[0].taxableAmountBasis };
  });
}

/** 候補から導出したサマリが既存サマリの証拠と一致するか判定する。 */
function hasReconciledSummaryEvidence(
  summary: ExtractedTaxSummary,
  candidateSummaries: ReturnType<typeof deriveReceiptTaxSummaries>,
  normalizedSources: ExtractedTaxSummary[],
  input: ReinterpretDraftTaxInput,
  rawObservationLines: ReturnType<typeof resolveObservationAmounts>,
  basisChangedForRate: boolean,
) {
  const derived = candidateSummaries.find(
    (entry) => entry.taxRatePercent === summary.taxRatePercent,
  );
  return (
    derived &&
    derived.warnings.length === 0 &&
    derived.taxableAmountYen === summary.taxableAmountYen &&
    derived.taxYen === summary.taxYen &&
    derived.taxableAmountBasis === summary.taxableAmountBasis &&
    hasPrintedSummaryAmounts(
      summary,
      normalizedSources,
      input,
      rawObservationLines,
      basisChangedForRate,
    )
  );
}

function resolveReconciledItemBases(
  items: ExtractedReceiptItem[],
  normalizedSources: ExtractedTaxSummary[],
  input: ReinterpretDraftTaxInput,
  rawObservationLines: ReturnType<typeof resolveObservationAmounts>,
): ExtractedReceiptItem[] {
  const candidates = buildReconciledBasisCandidates(items, normalizedSources, input);
  if (!candidates.some((item, index) => item.amountBasis !== items[index].amountBasis))
    return items;
  const candidateSummaries = deriveReceiptTaxSummaries({
    amountYen: input.amountYen,
    items: candidates,
    lines: rawObservationLines,
    classifications: input.receiptLineClassifications,
    correctedSummaries: input.correctedTaxSummaries,
  });
  const hasMatchingEvidence = normalizedSources.every((summary) =>
    hasReconciledSummaryEvidence(
      summary,
      candidateSummaries,
      normalizedSources,
      input,
      rawObservationLines,
      candidates.some(
        (item, index) =>
          item.taxRatePercent === summary.taxRatePercent &&
          item.amountBasis !== items[index].amountBasis,
      ),
    ),
  );
  return hasMatchingEvidence && candidateSummaries.length === normalizedSources.length
    ? candidates
    : items;
}

/** 商品変更により税率の再確認が必要な明細を判定する。 */
function resolveNeedsRateConfirmation(input: ReinterpretDraftTaxInput) {
  return input.items.map(
    (item, index) =>
      Boolean(item.taxReviewReasons?.includes(ITEM_IDENTITY_CHANGED)) &&
      !(input.override?.itemIndex === index && input.override.taxRatePercent != null) &&
      !(
        input.bulkUnresolvedOverride &&
        shouldApplyBulkOverride(item, draftItemToExtractedReceiptItem(item))
      ),
  );
}

/** 個別指定と一括指定を明細の税入力へ適用する。 */
function applyTaxOverrides(input: ReinterpretDraftTaxInput, needsRateConfirmation: boolean[]) {
  return input.items.map((item, index) => {
    const extracted = draftItemToExtractedReceiptItem(item);
    // 前回の判定理由は再計算する。OCR由来の一般的な注意は保持する。
    extracted.warnings = extracted.warnings.filter(
      (warning) => warning !== "unresolved_tax_rate" && warning !== "unresolved_amount_basis",
    );
    if (needsRateConfirmation[index]) {
      return {
        ...extracted,
        amountBasis:
          input.override?.itemIndex === index
            ? (input.override.amountBasis ?? extracted.amountBasis)
            : extracted.amountBasis,
        taxRatePercent: null,
        markers: [],
      };
    }
    if (input.override?.itemIndex === index) {
      return {
        ...extracted,
        taxRatePercent:
          input.override.taxRatePercent !== undefined
            ? input.override.taxRatePercent
            : extracted.taxRatePercent,
        amountBasis: input.override.amountBasis ?? extracted.amountBasis,
      };
    }
    if (
      input.bulkUnresolvedOverride &&
      shouldApplyBulkOverride(item, extracted) &&
      input.override?.itemIndex !== index
    ) {
      return {
        ...extracted,
        taxRatePercent: input.bulkUnresolvedOverride.taxRatePercent,
        amountBasis: input.bulkUnresolvedOverride.amountBasis,
      };
    }
    return extracted;
  });
}

/** OCR由来の税サマリを単一税率レシートの前提で正規化する。 */
function normalizeSourceSummaries(input: ReinterpretDraftTaxInput) {
  const sourceSummaries = input.sourceTaxSummaries ?? [];
  return sourceSummaries.map((summary) =>
    normalizeTaxSummary(summary, sourceSummaries.length === 1 ? input.amountYen : undefined),
  );
}

/** ユーザーの明示確認が残る税フィールドを明細ごとに求める。 */
function resolveConfirmedFields(
  input: ReinterpretDraftTaxInput,
  items: ExtractedReceiptItem[],
  needsRateConfirmation: boolean[],
) {
  return items.map((item, index) => {
    const original = input.items[index];
    const confirmed = new Set(getItemTaxConfirmedFields(original));
    const override = input.override?.itemIndex === index ? input.override : undefined;
    const bulk =
      input.bulkUnresolvedOverride &&
      shouldApplyBulkOverride(original, draftItemToExtractedReceiptItem(original));
    if (override?.amountBasis !== undefined || bulk) confirmed.add("amountBasis");
    if (override?.taxRatePercent !== undefined || bulk) confirmed.add("taxRatePercent");
    if (item.taxRatePercent === null || needsRateConfirmation[index])
      confirmed.delete("taxRatePercent");
    return (["amountBasis", "taxRatePercent"] as const).filter((field) => confirmed.has(field));
  });
}

/** 商品変更があった明細を税率未確定の状態へ戻す。 */
function restoreIdentityChangedItems(
  interpretedItems: ReceiptTaxInterpretation["items"],
  input: ReinterpretDraftTaxInput,
  needsRateConfirmation: boolean[],
): ReceiptTaxInterpretation["items"] {
  return interpretedItems.map((item, index) => {
    if (needsRateConfirmation[index]) {
      const rate =
        input.override?.itemIndex === index && input.override.taxRatePercent !== undefined
          ? input.override.taxRatePercent
          : (input.items[index].taxRatePercent ?? null);
      return {
        ...item,
        taxRatePercent: rate,
        allocatedTaxYen: 0,
        normalizedAmountYen: item.printedAmountYen,
        taxAllocationStatus: "unallocated" as const,
        taxContext: {
          status: "unresolved" as const,
          taxRatePercent: rate,
          amountBasis: item.amountBasis,
          reasons: [ITEM_IDENTITY_CHANGED, "unresolved_tax_rate"],
        },
        warnings: [...new Set([...item.warnings, "unresolved_tax_rate"])],
      };
    }
    return item;
  });
}

/** 非明示の税設定を未解決として残す明細を判定する。 */
function resolveUnresolvedSettings(
  input: ReinterpretDraftTaxInput,
  interpretedItems: ReceiptTaxInterpretation["items"],
  interpretation: ReceiptTaxInterpretation,
  rawObservationLines: ReceiptRawObservationLine[] | undefined,
  itemTaxWasConfirmed: (index: number) => boolean,
) {
  return interpretedItems.map((item, index) => {
    const original = input.items[index];
    return (
      original.taxResolutionSource !== undefined &&
      original.taxResolutionSource !== "item_explicit" &&
      (original.taxResolutionStatus === "unresolved" || !rawObservationLines?.length) &&
      !itemTaxWasConfirmed(index) &&
      !interpretation.taxSummaries.some(
        (summary) =>
          summary.taxRatePercent === item.taxRatePercent && summary.status === "verified",
      )
    );
  });
}

/** 登録用金額を計算し、未解決時は税未割当の明細へ戻す。 */
function resolveRegistrationAmounts({
  input,
  interpretedItems,
  interpretation,
  unresolvedSettings,
}: {
  input: ReinterpretDraftTaxInput;
  interpretedItems: ReceiptTaxInterpretation["items"];
  interpretation: ReceiptTaxInterpretation;
  unresolvedSettings: boolean[];
}) {
  const registrationItems =
    !input.useCalculatedRegistrationAmounts || unresolvedSettings.some(Boolean)
      ? undefined
      : calculateReceiptRegistrationItems(interpretedItems, input.amountYen, input.itemLinks ?? []);
  const calculatedItems = input.useCalculatedRegistrationAmounts
    ? (registrationItems ??
      interpretedItems.map((item) => ({
        ...item,
        allocatedTaxYen: 0,
        normalizedAmountYen: item.printedAmountYen,
        taxAllocationStatus: "unallocated" as const,
      })))
    : interpretedItems;
  const amountsResolved =
    (input.useCalculatedRegistrationAmounts ||
      (interpretation.taxSummaries.length > 0 &&
        interpretation.taxSummaries.every((summary) => summary.status === "verified"))) &&
    calculatedItems.every((item) => item.taxAllocationStatus === "allocated") &&
    calculatedItems.reduce((sum, item) => sum + item.normalizedAmountYen, 0) === input.amountYen;
  const effectiveItems = amountsResolved
    ? calculatedItems.map((item) => ({
        ...item,
        warnings: item.warnings.filter((warning) => warning !== "amount_mismatch"),
      }))
    : calculatedItems;
  return { effectiveItems, registrationItems };
}

/** 支払合計の印字または候補が入力合計と矛盾するか判定する。 */
function resolveReceiptTotalConflict(
  input: ReinterpretDraftTaxInput,
  printedPaymentTotalConflict: boolean,
) {
  return (
    input.useCalculatedRegistrationAmounts === true &&
    input.receiptTotalSource !== "user_confirmed" &&
    (printedPaymentTotalConflict ||
      input.receiptTotalSupportingCandidates?.some(
        (candidate) =>
          candidate.source === "explicit_label" && candidate.amountYen !== input.amountYen,
      ) === true)
  );
}

/** 外税明細に配分された税額を税率ごとに集計する。 */
function collectAllocatedExternalTaxByRate(
  registrationItems: ReturnType<typeof calculateReceiptRegistrationItems> | undefined,
) {
  const includedRates = new Set(
    registrationItems
      ?.filter((item) => item.amountBasis === "tax_included")
      .map((item) => item.taxRatePercent),
  );
  const allocatedExternalTaxByRate = new Map<TaxRatePercent, number>();
  for (const item of registrationItems ?? []) {
    const rate = item.taxRatePercent;
    if (rate !== null && !includedRates.has(rate)) {
      allocatedExternalTaxByRate.set(
        rate,
        (allocatedExternalTaxByRate.get(rate) ?? 0) + item.allocatedTaxYen,
      );
    }
  }
  return allocatedExternalTaxByRate;
}

/** 税率別サマリへ印字証拠と配分税額の矛盾・根拠を反映する。 */
function reconcileSummaryEvidence({
  interpretation,
  normalizedSources,
  input,
  rawObservationLines,
  allocatedExternalTaxByRate,
  printedTaxesByRate,
}: {
  interpretation: ReceiptTaxInterpretation;
  normalizedSources: ExtractedTaxSummary[];
  input: ReinterpretDraftTaxInput;
  rawObservationLines: ReturnType<typeof resolveObservationAmounts>;
  allocatedExternalTaxByRate: Map<TaxRatePercent, number>;
  printedTaxesByRate: Map<TaxRatePercent, number[]>;
}) {
  return interpretation.taxSummaries.map((summary) => {
    const rate = summary.taxRatePercent;
    const allocatedTax = allocatedExternalTaxByRate.get(rate);
    if (
      allocatedTax !== undefined &&
      printedTaxesByRate.get(rate)?.some((tax) => tax !== allocatedTax)
    ) {
      return {
        ...summary,
        warnings: [...new Set([...summary.warnings, "contradictory_receipt_tax_evidence"])],
      };
    }
    const matching = normalizedSources.filter(
      (entry) => entry.taxRatePercent === summary.taxRatePercent,
    );
    const source = matching.length === 1 ? matching[0] : undefined;
    if (
      summary.status !== "verified" ||
      source?.status !== "verified" ||
      source.taxableAmountYen !== summary.taxableAmountYen ||
      source.taxYen !== summary.taxYen ||
      source.taxableAmountBasis !== summary.taxableAmountBasis ||
      !hasPrintedSummaryAmounts(summary, normalizedSources, input, rawObservationLines)
    )
      return summary;
    return {
      ...summary,
      reasons: [...new Set([...(summary.reasons ?? []), ...(source.reasons ?? [])])],
    };
  });
}

/** 税額読み取り修正を税額判断へ反映する。 */
function resolveTaxDecision(
  interpretation: ReceiptTaxInterpretation,
  taxSummaries: ExtractedTaxSummary[],
) {
  const hasTaxReadingCorrection = taxSummaries.some((summary) =>
    summary.userEditedFields?.includes("taxYen"),
  );
  return hasTaxReadingCorrection
    ? {
        ...interpretation.decision,
        taxAmount: {
          ...interpretation.decision.taxAmount,
          userConfirmedTaxYen: taxSummaries.reduce((sum, summary) => sum + summary.taxYen, 0),
          source: "user" as const,
        },
      }
    : interpretation.decision;
}

/** 再解釈結果へ明細・税サマリ・税額判断を組み立てる。 */
function buildResolvedInterpretation({
  interpretation,
  effectiveItems,
  normalizedSources,
  input,
  rawObservationLines,
  allocatedExternalTaxByRate,
  printedTaxesByRate,
  taxSummaries,
}: {
  interpretation: ReceiptTaxInterpretation;
  effectiveItems: ReturnType<typeof resolveRegistrationAmounts>["effectiveItems"];
  normalizedSources: ExtractedTaxSummary[];
  input: ReinterpretDraftTaxInput;
  rawObservationLines: ReturnType<typeof resolveObservationAmounts>;
  allocatedExternalTaxByRate: Map<TaxRatePercent, number>;
  printedTaxesByRate: Map<TaxRatePercent, number[]>;
  taxSummaries: ExtractedTaxSummary[];
}) {
  return {
    ...interpretation,
    taxSummaries: reconcileSummaryEvidence({
      interpretation,
      normalizedSources,
      input,
      rawObservationLines,
      allocatedExternalTaxByRate,
      printedTaxesByRate,
    }),
    items: effectiveItems,
    decision: resolveTaxDecision(interpretation, taxSummaries),
  };
}

/** 再解釈した明細をdraft保存用の税フィールドへ変換する。 */
function buildReinterpretedItemFields({
  input,
  effectiveItems,
  confirmedFields,
  unresolvedSettings,
  itemTaxWasConfirmed,
}: {
  input: ReinterpretDraftTaxInput;
  effectiveItems: ReturnType<typeof resolveRegistrationAmounts>["effectiveItems"];
  confirmedFields: ReturnType<typeof resolveConfirmedFields>;
  unresolvedSettings: boolean[];
  itemTaxWasConfirmed: (index: number) => boolean;
}): ReinterpretDraftTaxResult["itemFields"] {
  return effectiveItems.map((item, index) => {
    const fields = {
      ...interpretedItemToDraftFields(item),
      taxConfirmedFields: confirmedFields[index],
    };
    if (
      (!input.useCalculatedRegistrationAmounts || unresolvedSettings[index]) &&
      fields.taxAllocationStatus !== "allocated" &&
      !itemTaxWasConfirmed(index)
    ) {
      return {
        ...fields,
        taxResolutionStatus: "unresolved" as const,
        taxResolutionSource: input.items[index].taxResolutionSource,
      };
    }
    return fields;
  });
}

/** override・source summary・明細basis照合を済ませた再解釈入力を準備する。 */
function prepareDraftTaxReinterpretation(input: ReinterpretDraftTaxInput) {
  const rawObservationLines = splitCombinedSummaryLines(
    resolveObservationAmounts(input.rawObservationLines),
  );
  const needsRateConfirmation = resolveNeedsRateConfirmation(input);
  const adjustedItems = applyTaxOverrides(input, needsRateConfirmation);
  const normalizedSources = normalizeSourceSummaries(input);
  const items = resolveReconciledItemBases(
    adjustedItems,
    normalizedSources,
    input,
    rawObservationLines,
  );
  const confirmedFields = resolveConfirmedFields(input, items, needsRateConfirmation);
  // 「不明」の選択は自動補完を止めるために記録するが、税額の確定には使わない。
  const itemTaxWasConfirmed = (index: number): boolean =>
    confirmedFields[index].length === 2 && items[index].amountBasis !== "unknown";
  return {
    rawObservationLines,
    needsRateConfirmation,
    normalizedSources,
    items,
    confirmedFields,
    itemTaxWasConfirmed,
  };
}

type PreparedDraftTaxReinterpretation = ReturnType<typeof prepareDraftTaxReinterpretation>;

/** 照合済み明細から税率別サマリと印字税額の矛盾を解析する。 */
function analyzeReinterpretedReceiptTax(
  input: ReinterpretDraftTaxInput,
  prepared: PreparedDraftTaxReinterpretation,
) {
  return analyzeReceiptTaxSummaries({
    paidTotalConfirmed: input.receiptTotalSource === "user_confirmed",
    amountYen: input.amountYen,
    items: prepared.items,
    allowEstimates: prepared.items.every(
      (item, index) =>
        item.amountBasis !== "unknown" &&
        item.taxRatePercent !== null &&
        prepared.itemTaxWasConfirmed(index),
    ),
    correctedSummaries: input.correctedTaxSummaries,
    lines: prepared.rawObservationLines,
    classifications: input.receiptLineClassifications,
  });
}

/** 税サマリを使ってレシート全体と明細の税解釈を実行する。 */
function interpretReinterpretedReceiptTax(
  input: ReinterpretDraftTaxInput,
  prepared: PreparedDraftTaxReinterpretation,
  taxSummaries: ReturnType<typeof analyzeReceiptTaxSummaries>["taxSummaries"],
) {
  return interpretReceiptTax({
    amountYen: input.amountYen,
    receiptTotalSource: input.receiptTotalSource,
    receiptTotalConfidence: input.receiptTotalConfidence,
    receiptTotalSupportingCandidates: input.receiptTotalSupportingCandidates,
    items: prepared.items,
    taxSummaries,
    markerDefinitions: input.markerDefinitions,
    rawObservationLines: prepared.rawObservationLines,
    receiptLineClassifications: input.receiptLineClassifications,
  });
}

/** ユーザー入力・税解釈・登録金額を組み合わせて最終的な再解釈結果を組み立てる。 */
export function reinterpretDraftTax(input: ReinterpretDraftTaxInput): ReinterpretDraftTaxResult {
  const prepared = prepareDraftTaxReinterpretation(input);
  const { taxSummaries, printedPaymentTotalConflict, printedTaxesByRate } =
    analyzeReinterpretedReceiptTax(input, prepared);
  const interpretation = interpretReinterpretedReceiptTax(input, prepared, taxSummaries);
  const interpretedItems = restoreIdentityChangedItems(
    interpretation.items,
    input,
    prepared.needsRateConfirmation,
  );
  const unresolvedSettings = resolveUnresolvedSettings(
    input,
    interpretedItems,
    interpretation,
    prepared.rawObservationLines,
    prepared.itemTaxWasConfirmed,
  );
  const { effectiveItems, registrationItems } = resolveRegistrationAmounts({
    input,
    interpretedItems,
    interpretation,
    unresolvedSettings,
  });
  const receiptTotalConflict = resolveReceiptTotalConflict(input, printedPaymentTotalConflict);
  const allocatedExternalTaxByRate = collectAllocatedExternalTaxByRate(registrationItems);
  const resolvedInterpretation = buildResolvedInterpretation({
    interpretation,
    effectiveItems,
    normalizedSources: prepared.normalizedSources,
    input,
    rawObservationLines: prepared.rawObservationLines,
    allocatedExternalTaxByRate,
    printedTaxesByRate,
    taxSummaries,
  });

  return {
    interpretation: resolvedInterpretation,
    receiptTotalConflict,
    itemFields: buildReinterpretedItemFields({
      input,
      effectiveItems,
      confirmedFields: prepared.confirmedFields,
      unresolvedSettings,
      itemTaxWasConfirmed: prepared.itemTaxWasConfirmed,
    }),
  };
}

export function resolveAmountBasisFromSummary(summary: ExtractedTaxSummary): AmountBasis | null {
  if (summary.taxableAmountBasis === "tax_included") {
    return "tax_included";
  }
  if (summary.taxableAmountBasis === "tax_excluded") {
    return "tax_excluded";
  }
  if (summary.taxMode === "external") {
    return "tax_excluded";
  }
  if (summary.taxMode === "included") {
    return "tax_included";
  }
  return null;
}
