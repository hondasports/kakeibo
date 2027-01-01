import { collectTaxEvidence } from "./collectTaxEvidence";
import { interpretReceiptTaxDecision } from "./interpretReceiptTaxDecision";
import { normalizeAmounts } from "./normalizeAmounts";
import { normalizeTaxSummaries } from "./normalizeTaxSummaries";
import { reconcileTaxSummaries } from "./reconcileTaxSummaries";
import { resolveTaxContext } from "./resolveTaxContext";
import { resolveReceiptTotal } from "./resolveReceiptTotal";
import type { ExtractedTaxSummary, ReceiptTaxInput, ReceiptTaxInterpretation } from "./types";
import { validateConsistency } from "./validateConsistency";
import { AMBIGUOUS_RECEIPT_TOTAL_WARNING } from "./warnings";

type TaxSummaryReconciliation = ReturnType<typeof reconcileTaxSummaries>;

/** 照合済み税サマリを正規化し、計算可能なverifiedサマリを選ぶ。 */
function normalizeReceiptTaxSummaries(amountYen: number, reconciliation: TaxSummaryReconciliation) {
  const normalizedAllSummaries = normalizeTaxSummaries({
    amountYen,
    taxSummaries: reconciliation.taxSummaries,
    resolvableTaxSummaries: reconciliation.resolvableTaxSummaries,
  });
  const normalizedResolvableSummaries = normalizeTaxSummaries({
    amountYen,
    taxSummaries: reconciliation.resolvableTaxSummaries,
    resolvableTaxSummaries: reconciliation.resolvableTaxSummaries,
  });
  const processableSummaries = normalizedResolvableSummaries.filter(
    (summary): summary is ExtractedTaxSummary & { status: "verified" } =>
      summary.status === "verified",
  );
  return { normalizedAllSummaries, processableSummaries };
}

/** 税コンテキストを使って明細金額を正規化し、未確定な0%サマリ配分を未配分へ戻す。 */
function normalizeReceiptTaxItems(args: {
  input: ReceiptTaxInput;
  processableSummaries: (ExtractedTaxSummary & { status: "verified" })[];
  normalizedAllSummaries: ExtractedTaxSummary[];
}) {
  const { input, processableSummaries, normalizedAllSummaries } = args;
  const evidence = collectTaxEvidence({
    ...input,
    taxSummaries: processableSummaries,
  });
  const contexts = resolveTaxContext({
    amountYen: input.amountYen,
    items: input.items,
    taxSummaries: processableSummaries,
    evidence,
  });
  return normalizeAmounts({
    amountYen: input.amountYen,
    items: input.items,
    contexts,
    taxSummaries: processableSummaries,
  }).map((item) =>
    item.taxRatePercent === 0 &&
    normalizedAllSummaries.some(
      (summary) =>
        summary.taxRatePercent === 0 &&
        summary.status !== "verified" &&
        summary.status !== "coherent",
    )
      ? { ...item, taxAllocationStatus: "unallocated" as const }
      : item,
  );
}

/** 税サマリ照合・合計解決・整合性検証の警告を重複なく連結する。 */
function buildReceiptTaxWarnings(args: {
  reconciliation: TaxSummaryReconciliation;
  receiptTotalResolution: ReceiptTaxInterpretation["receiptTotalResolution"];
  validationWarnings: string[];
}): string[] {
  const { reconciliation, receiptTotalResolution, validationWarnings } = args;
  return [
    ...new Set([
      ...reconciliation.duplicateWarnings,
      ...reconciliation.conflictingWarnings,
      ...(receiptTotalResolution.status === "ambiguous" ? [AMBIGUOUS_RECEIPT_TOTAL_WARNING] : []),
      ...validationWarnings,
    ]),
  ];
}

/** 明細・税サマリ・合計証拠からレシート全体の税解釈を導出する。 */
export function interpretReceiptTax(input: ReceiptTaxInput): ReceiptTaxInterpretation {
  // markers への旧形式畳み込みは入力側（parser・永続 read の fold）で済むためここでは正規化しない
  const normalizedInput = { ...input };
  const reconciliation = reconcileTaxSummaries(normalizedInput);
  const receiptTotalResolution = resolveReceiptTotal({
    amountYen: input.amountYen,
    source: input.receiptTotalSource,
    confidence: input.receiptTotalConfidence,
    supportingCandidates: input.receiptTotalSupportingCandidates,
    taxSummaries: reconciliation.taxSummaries,
  });
  const { normalizedAllSummaries, processableSummaries } = normalizeReceiptTaxSummaries(
    input.amountYen,
    reconciliation,
  );
  const items = normalizeReceiptTaxItems({
    input: normalizedInput,
    processableSummaries,
    normalizedAllSummaries,
  });
  const validationWarnings = validateConsistency({
    amountYen: input.amountYen,
    items,
    taxSummaries: processableSummaries,
  });
  const decision = interpretReceiptTaxDecision({
    ...normalizedInput,
    taxSummaries: normalizedAllSummaries,
  });
  return {
    items,
    taxSummaries: normalizedAllSummaries,
    receiptTotalResolution,
    decision,
    warnings: buildReceiptTaxWarnings({
      reconciliation,
      receiptTotalResolution,
      validationWarnings,
    }),
  };
}
