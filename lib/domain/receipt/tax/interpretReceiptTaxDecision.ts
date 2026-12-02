import type {
  ExtractedTaxSummary,
  PriceTaxTreatment,
  ReceiptTaxAmountDecision,
  ReceiptTaxDecision,
  ReceiptTaxDecisionCandidate,
  ReceiptTaxDecisionSource,
  ReceiptTaxInput,
  RoundingMethod,
  TaxRateComposition,
} from "./types";
import { canonicalTaxSummaryStatus } from "./taxSummaryConsistency";
import { distinctTaxSummaryAmounts } from "./taxAmountBasis";
import type { AxisEvidence } from "./interpretTaxEvidence";
import {
  TAX_AMOUNT_LABEL_PATTERN,
  hasExcludedClassificationRole,
  isNonTaxEvidenceLine,
  sourceRank,
  explicitLabelEvidence,
  markerEvidence,
  positionEvidence,
  aiAxisEvidence,
  reconciliationAxisEvidence,
  arithmeticTreatment,
} from "./interpretTaxEvidence";
function chooseAxis<TValue extends string>(
  evidence: AxisEvidence<TValue>[],
  unknown: TValue,
): AxisEvidence<TValue> {
  const userSelection = evidence.find((entry) => entry.source === "user");
  if (userSelection) return userSelection;
  const known = evidence.filter((entry) => entry.value !== unknown);
  if (known.length === 0) return { value: unknown, source: "ai", evidence: [] };
  return [...known].sort((left, right) => sourceRank(left.source) - sourceRank(right.source))[0]!;
}

function estimateTax(summary: ExtractedTaxSummary): number | undefined {
  if (summary.taxRatePercent !== 8 && summary.taxRatePercent !== 10) return undefined;
  const round = (value: number) => {
    switch (summary.roundingMethod) {
      case "floor":
        return Math.floor(value);
      case "ceil":
        return Math.ceil(value);
      case "round":
      case "unknown":
        return Math.round(value);
    }
  };
  if (summary.taxableAmountBasis === "tax_excluded") {
    return Math.max(0, round((summary.taxableAmountYen * summary.taxRatePercent) / 100));
  }
  if (summary.taxableAmountBasis === "tax_included") {
    return Math.max(
      0,
      round((summary.taxableAmountYen * summary.taxRatePercent) / (100 + summary.taxRatePercent)),
    );
  }
  return undefined;
}

function resolveRoundingMethod(summaries: ExtractedTaxSummary[]): RoundingMethod {
  const methods = new Set(summaries.map((summary) => summary.roundingMethod));
  return methods.size === 1 ? [...methods][0]! : "unknown";
}

type TaxAmountResolution = {
  decision: ReceiptTaxAmountDecision;
  conflictingPrintedLines: boolean;
  dependsOnUnverifiedSummary: boolean;
};

type PrintedTaxLine = { amountYen: number; normalized: string };

/** 生レシート行から税額らしい印字行だけを抽出する。 */
function collectPrintedTaxLines(input: ReceiptTaxInput): PrintedTaxLine[] {
  const classificationByIndex = new Map(
    (input.receiptLineClassifications ?? []).map((classification) => [
      classification.sourceLineIndex,
      classification,
    ]),
  );
  return (input.rawObservationLines ?? []).flatMap((line) => {
    const classification = classificationByIndex.get(line.sourceLineIndex);
    const normalized = line.rawText.normalize("NFKC");
    const classifiedRole = classification?.candidates[0]?.role;
    const isTaxAmount =
      !isNonTaxEvidenceLine(line, classification) &&
      (classifiedRole === undefined || classifiedRole === "tax") &&
      TAX_AMOUNT_LABEL_PATTERN.test(normalized) &&
      !/(?:対象|小計)/.test(normalized);
    return isTaxAmount && line.amountYen !== null
      ? [{ amountYen: line.amountYen, normalized }]
      : [];
  });
}

type PrintedTaxLineGroups = {
  genericDetails: PrintedTaxLine[];
  grandTotals: PrintedTaxLine[];
  rateDetails: PrintedTaxLine[];
};

/** 印字税額行を合計行・税率別行・その他行へ分ける。 */
function groupPrintedTaxLines(printedLines: PrintedTaxLine[]): PrintedTaxLineGroups {
  const grandTotals = printedLines.filter((line) =>
    /(?:税額?合計|消費税(?:合計|計))/.test(line.normalized),
  );
  const rateDetails = printedLines.filter(
    (line) =>
      !grandTotals.includes(line) &&
      /(?:^|\D)(?:8|10)\s*%|軽減(?:税率|税)|標準(?:税率|税)/.test(line.normalized),
  );
  const genericDetails = printedLines.filter(
    (line) => !grandTotals.includes(line) && !rateDetails.includes(line),
  );
  return { genericDetails, grandTotals, rateDetails };
}

/** 合計行・税率別行・単一行の優先順で印字税額を選ぶ。 */
function resolvePrintedTaxYen(
  { grandTotals, rateDetails }: PrintedTaxLineGroups,
  printedLines: PrintedTaxLine[],
) {
  const uniqueGrandTotals = [...new Set(grandTotals.map((line) => line.amountYen))];
  const rateDetailTotal = rateDetails.reduce((sum, line) => sum + line.amountYen, 0);
  return {
    printedTaxYen:
      uniqueGrandTotals.length === 1
        ? uniqueGrandTotals[0]!
        : rateDetails.length > 0
          ? rateDetailTotal
          : printedLines.length === 1
            ? printedLines[0]!.amountYen
            : undefined,
    rateDetailTotal,
    uniqueGrandTotals,
  };
}

/** 複数合計・合計と内訳の不一致・税額未決定を矛盾として検出する。 */
function hasPrintedTaxConflict({
  genericDetails,
  printedTaxYen,
  rateDetailTotal,
  rateDetails,
  uniqueGrandTotals,
}: {
  genericDetails: PrintedTaxLine[];
  printedTaxYen: number | undefined;
  rateDetailTotal: number;
  rateDetails: PrintedTaxLine[];
  uniqueGrandTotals: number[];
}) {
  return (
    uniqueGrandTotals.length > 1 ||
    (uniqueGrandTotals.length === 1 &&
      rateDetails.length > 0 &&
      uniqueGrandTotals[0] !== rateDetailTotal) ||
    (uniqueGrandTotals.length === 1 &&
      genericDetails.some((line) => line.amountYen !== uniqueGrandTotals[0])) ||
    printedTaxYen === undefined
  );
}

/** 印字された税額行から税額決定と矛盾有無を解決する。 */
function decidePrintedTaxAmount(
  printedLines: PrintedTaxLine[],
  roundingMethod: RoundingMethod,
): TaxAmountResolution {
  const groups = groupPrintedTaxLines(printedLines);
  const { printedTaxYen, rateDetailTotal, uniqueGrandTotals } = resolvePrintedTaxYen(
    groups,
    printedLines,
  );
  const conflictingPrintedLines = hasPrintedTaxConflict({
    genericDetails: groups.genericDetails,
    printedTaxYen,
    rateDetailTotal,
    rateDetails: groups.rateDetails,
    uniqueGrandTotals,
  });
  return {
    decision: { printedTaxYen, roundingMethod, source: "printed" },
    conflictingPrintedLines,
    dependsOnUnverifiedSummary: false,
  };
}

/** verifiedな税サマリだけから推定税額決定を作る。 */
function estimateTaxAmountDecision(
  summaries: ExtractedTaxSummary[],
  roundingMethod: RoundingMethod,
): TaxAmountResolution {
  const dependsOnUnverifiedSummary = summaries.some(
    (summary) =>
      canonicalTaxSummaryStatus(summary.status) !== "verified" &&
      estimateTax(summary) !== undefined,
  );
  const estimates = distinctTaxSummaryAmounts(
    summaries.filter((summary) => canonicalTaxSummaryStatus(summary.status) === "verified"),
  )
    .map(estimateTax)
    .filter((value): value is number => value !== undefined);
  return {
    decision:
      estimates.length > 0 && !dependsOnUnverifiedSummary
        ? {
            estimatedTaxYen: estimates.reduce((sum, amount) => sum + amount, 0),
            roundingMethod,
            source: "estimated",
          }
        : { roundingMethod, source: "unknown" },
    conflictingPrintedLines: false,
    dependsOnUnverifiedSummary,
  };
}

/** 印字行を優先し、なければ税サマリから全体税額決定を作る。 */
function taxAmountDecision(input: ReceiptTaxInput): TaxAmountResolution {
  const printedLines = collectPrintedTaxLines(input);
  const roundingMethod = resolveRoundingMethod(input.taxSummaries);
  if (printedLines.length > 0) {
    return decidePrintedTaxAmount(printedLines, roundingMethod);
  }
  return estimateTaxAmountDecision(input.taxSummaries, roundingMethod);
}

type CollectedAxisInputs = ReturnType<typeof collectAxisEvidenceInputs>;

/** 軸証拠の収集に必要なsource別証拠を一度だけ読む。 */
function collectAxisEvidenceInputs(input: ReceiptTaxInput) {
  return {
    explicit: explicitLabelEvidence(input),
    marker: markerEvidence(input),
    ai: aiAxisEvidence(input),
    reconciliation: reconciliationAxisEvidence(input),
    arithmetic: arithmeticTreatment(input),
    position: positionEvidence(input),
  };
}

/** 価格区分の候補証拠をsource優先順で集める。 */
function collectPriceAxisEvidence(
  input: ReceiptTaxInput,
  { explicit, ai, reconciliation, arithmetic, position }: CollectedAxisInputs,
): AxisEvidence<PriceTaxTreatment>[] {
  return [
    ...(input.userOverride?.priceTaxTreatment !== undefined
      ? [
          {
            value: input.userOverride.priceTaxTreatment,
            source: "user" as const,
            evidence: ["user_override:treatment"],
          },
        ]
      : []),
    ...(explicit.treatment !== "unknown"
      ? [
          {
            value: explicit.treatment,
            source: "explicitLabel" as const,
            evidence: explicit.evidence,
          },
        ]
      : []),
    ...(position?.treatment !== undefined && position.treatment !== "unknown"
      ? [
          {
            value: position.treatment,
            source: "position" as const,
            evidence: position.evidence,
          },
        ]
      : []),
    ...(reconciliation.treatment !== "unknown"
      ? [
          {
            value: reconciliation.treatment,
            source: "reconciliation" as const,
            evidence: reconciliation.evidence,
          },
        ]
      : []),
    ...(ai.treatment !== "unknown"
      ? [{ value: ai.treatment, source: "ai" as const, evidence: ai.evidence }]
      : []),
    ...(arithmetic !== "unknown"
      ? [
          {
            value: arithmetic,
            source: "ai" as const,
            evidence: [`arithmetic:treatment_${arithmetic}`],
          },
        ]
      : []),
  ];
}

/** 税率構成の候補証拠をsource優先順で集める。 */
function collectRateAxisEvidence(
  input: ReceiptTaxInput,
  { explicit, marker, ai, reconciliation, position }: CollectedAxisInputs,
): AxisEvidence<TaxRateComposition>[] {
  return [
    ...(input.userOverride?.taxRateComposition !== undefined
      ? [
          {
            value: input.userOverride.taxRateComposition,
            source: "user" as const,
            evidence: ["user_override:composition"],
          },
        ]
      : []),
    ...(explicit.composition !== "unknown"
      ? [
          {
            value: explicit.composition,
            source: "explicitLabel" as const,
            evidence: explicit.evidence,
          },
        ]
      : []),
    ...(marker ? [marker] : []),
    ...(position?.composition !== undefined
      ? [
          {
            value: position.composition,
            source: "position" as const,
            evidence: position.evidence,
          },
        ]
      : []),
    ...(reconciliation.composition !== "unknown"
      ? [
          {
            value: reconciliation.composition,
            source: "reconciliation" as const,
            evidence: reconciliation.evidence,
          },
        ]
      : []),
    ...(ai.composition !== "unknown"
      ? [{ value: ai.composition, source: "ai" as const, evidence: ai.evidence }]
      : []),
  ];
}

/** 各証拠sourceから価格区分・税率構成の候補証拠を集める。 */
function collectAxisEvidence(input: ReceiptTaxInput) {
  const inputs = collectAxisEvidenceInputs(input);
  return {
    priceEvidence: collectPriceAxisEvidence(input, inputs),
    rateEvidence: collectRateAxisEvidence(input, inputs),
    position: inputs.position,
    reconciliation: inputs.reconciliation,
  };
}

function candidate(
  priceTaxTreatment: PriceTaxTreatment,
  taxRateComposition: TaxRateComposition,
  source: ReceiptTaxDecisionSource,
  evidence: string[],
  status: ReceiptTaxDecisionCandidate["resolutionStatus"],
  reasons: string[],
): ReceiptTaxDecisionCandidate {
  return {
    priceTaxTreatment,
    taxRateComposition,
    resolutionStatus: status,
    resolutionSource: source,
    evidence,
    reasons,
  };
}

/** 同位または上位sourceに選択値と異なる既知値があるか判定する。 */
function hasAxisConflict<TValue extends string>(
  selected: AxisEvidence<TValue>,
  evidence: AxisEvidence<TValue>[],
  unknown: TValue,
) {
  return (
    selected.source !== "user" &&
    evidence.some(
      (entry) =>
        entry.value !== selected.value &&
        entry.value !== unknown &&
        sourceRank(entry.source) <= sourceRank(selected.source),
    )
  );
}

/** 非税調整行の除外があったか判定する。 */
function hasNonTaxAdjustmentLines(input: ReceiptTaxInput) {
  return (
    (input.receiptLineClassifications ?? []).some(hasExcludedClassificationRole) ||
    (input.rawObservationLines ?? []).some((line) =>
      isNonTaxEvidenceLine(
        line,
        (input.receiptLineClassifications ?? []).find(
          (classification) => classification.sourceLineIndex === line.sourceLineIndex,
        ),
      ),
    )
  );
}

type DecisionDiagnosticInput = {
  input: ReceiptTaxInput;
  selectedPrice: AxisEvidence<PriceTaxTreatment>;
  selectedRate: AxisEvidence<TaxRateComposition>;
  priceEvidence: AxisEvidence<PriceTaxTreatment>[];
  rateEvidence: AxisEvidence<TaxRateComposition>[];
  reconciliation: ReturnType<typeof reconciliationAxisEvidence>;
  position: ReturnType<typeof positionEvidence>;
  taxAmountResolution: ReturnType<typeof taxAmountDecision>;
};

type DecisionDiagnosticFlags = {
  axesHavePrimaryEvidence: boolean;
  dependsOnUnverifiedSummary: boolean;
  estimatedWithUnknownRounding: boolean;
  missingAxis: boolean;
  selectedPriceConflicts: boolean;
  selectedRateConflicts: boolean;
  summariesContradict: boolean;
};

/** 税決定statusに影響する矛盾・不足フラグを集める。 */
function collectDecisionDiagnosticFlags({
  input,
  selectedPrice,
  selectedRate,
  priceEvidence,
  rateEvidence,
  reconciliation,
  taxAmountResolution,
}: DecisionDiagnosticInput): DecisionDiagnosticFlags {
  const selectedPriceConflicts = hasAxisConflict(selectedPrice, priceEvidence, "unknown");
  const selectedRateConflicts = hasAxisConflict(selectedRate, rateEvidence, "unknown");
  const summariesContradict =
    input.taxSummaries.some(
      (summary) => canonicalTaxSummaryStatus(summary.status) === "contradictory",
    ) ||
    reconciliation.mismatch ||
    taxAmountResolution.conflictingPrintedLines;
  const strongSources: ReceiptTaxDecisionSource[] = [
    "user",
    "explicitLabel",
    "marker",
    "position",
    "reconciliation",
  ];
  const taxAmount = taxAmountResolution.decision;
  return {
    axesHavePrimaryEvidence:
      strongSources.includes(selectedPrice.source) && strongSources.includes(selectedRate.source),
    dependsOnUnverifiedSummary: taxAmountResolution.dependsOnUnverifiedSummary,
    estimatedWithUnknownRounding:
      taxAmount.source === "estimated" && taxAmount.roundingMethod === "unknown",
    missingAxis: selectedPrice.value === "unknown" || selectedRate.value === "unknown",
    selectedPriceConflicts,
    selectedRateConflicts,
    summariesContradict,
  };
}

/** 税額矛盾に関する診断理由を並べる。 */
function buildContradictionDiagnosticReasons({
  flags,
  reconciliation,
  taxAmountResolution,
}: {
  flags: DecisionDiagnosticFlags;
  reconciliation: ReturnType<typeof reconciliationAxisEvidence>;
  taxAmountResolution: ReturnType<typeof taxAmountDecision>;
}) {
  return [
    ...(flags.summariesContradict ? ["contradictory_tax_summary"] : []),
    ...(reconciliation.mismatch ? ["receipt_reconciliation_mismatch"] : []),
    ...(taxAmountResolution.conflictingPrintedLines ? ["conflicting_printed_tax_lines"] : []),
  ];
}

/** 軸証拠の競合・不足に関する診断理由を並べる。 */
function buildAxisDiagnosticReasons(flags: DecisionDiagnosticFlags) {
  return [
    ...(flags.selectedPriceConflicts ? ["conflicting_price_evidence"] : []),
    ...(flags.selectedRateConflicts ? ["conflicting_rate_evidence"] : []),
    ...(flags.missingAxis ? ["unresolved_tax_axis"] : []),
    ...(!flags.axesHavePrimaryEvidence ? ["insufficient_primary_evidence"] : []),
  ];
}

/** 推定税額の根拠不足に関する診断理由を並べる。 */
function buildEstimateDiagnosticReasons(flags: DecisionDiagnosticFlags) {
  return [
    ...(flags.estimatedWithUnknownRounding ? ["estimated_tax_with_unknown_rounding"] : []),
    ...(flags.dependsOnUnverifiedSummary ? ["unverified_tax_summary_for_estimate"] : []),
  ];
}

/** レシート行の位置・除外に関する診断理由を並べる。 */
function buildReceiptContextDiagnosticReasons(
  input: ReceiptTaxInput,
  position: ReturnType<typeof positionEvidence>,
) {
  return [
    ...(position ? ["tax_line_in_receipt_footer"] : []),
    ...(hasNonTaxAdjustmentLines(input) ? ["non_tax_adjustment_lines_excluded"] : []),
  ];
}

/** 税決定の診断理由を優先順位どおりに並べる。 */
function buildDecisionDiagnosticReasons({
  flags,
  input,
  position,
  reconciliation,
  taxAmountResolution,
}: {
  flags: DecisionDiagnosticFlags;
  input: ReceiptTaxInput;
  position: ReturnType<typeof positionEvidence>;
  reconciliation: ReturnType<typeof reconciliationAxisEvidence>;
  taxAmountResolution: ReturnType<typeof taxAmountDecision>;
}) {
  return [
    ...buildContradictionDiagnosticReasons({ flags, reconciliation, taxAmountResolution }),
    ...buildAxisDiagnosticReasons(flags),
    ...buildEstimateDiagnosticReasons(flags),
    ...buildReceiptContextDiagnosticReasons(input, position),
  ];
}

/** 矛盾・不足フラグから税決定の解決statusを返す。 */
function resolveDecisionDiagnosticStatus(
  flags: DecisionDiagnosticFlags,
): ReceiptTaxDecisionCandidate["resolutionStatus"] {
  return flags.summariesContradict
    ? "contradictory"
    : flags.missingAxis ||
        !flags.axesHavePrimaryEvidence ||
        flags.estimatedWithUnknownRounding ||
        flags.dependsOnUnverifiedSummary ||
        flags.selectedPriceConflicts ||
        flags.selectedRateConflicts
      ? "ambiguous"
      : "verified";
}

/** 選択済み税証拠の矛盾・不足からstatusと理由を決める。 */
function resolveDecisionDiagnostics(args: DecisionDiagnosticInput) {
  const flags = collectDecisionDiagnosticFlags(args);
  const reasons = buildDecisionDiagnosticReasons({
    flags,
    input: args.input,
    position: args.position,
    reconciliation: args.reconciliation,
    taxAmountResolution: args.taxAmountResolution,
  });
  const status = resolveDecisionDiagnosticStatus(flags);
  return { reasons, status };
}

/** 選択候補と下位代替候補を組み立てる。 */
function buildDecisionCandidates({
  selectedPrice,
  selectedRate,
  source,
  status,
  reasons,
  priceEvidence,
  rateEvidence,
}: {
  selectedPrice: AxisEvidence<PriceTaxTreatment>;
  selectedRate: AxisEvidence<TaxRateComposition>;
  source: ReceiptTaxDecisionSource;
  status: ReceiptTaxDecisionCandidate["resolutionStatus"];
  reasons: string[];
  priceEvidence: AxisEvidence<PriceTaxTreatment>[];
  rateEvidence: AxisEvidence<TaxRateComposition>[];
}) {
  return [
    candidate(
      selectedPrice.value,
      selectedRate.value,
      source,
      [...new Set([...selectedPrice.evidence, ...selectedRate.evidence])],
      status,
      reasons,
    ),
    ...priceEvidence
      .filter(
        (entry) => entry.value !== selectedPrice.value || entry.source !== selectedPrice.source,
      )
      .map((entry) =>
        candidate(entry.value, selectedRate.value, entry.source, entry.evidence, "ambiguous", [
          "lower_priority_alternative",
        ]),
      ),
    ...rateEvidence
      .filter((entry) => entry.value !== selectedRate.value || entry.source !== selectedRate.source)
      .map((entry) =>
        candidate(selectedPrice.value, entry.value, entry.source, entry.evidence, "ambiguous", [
          "lower_priority_alternative",
        ]),
      ),
  ];
}

export function interpretReceiptTaxDecision(input: ReceiptTaxInput): ReceiptTaxDecision {
  const { priceEvidence, rateEvidence, position, reconciliation } = collectAxisEvidence(input);

  const selectedPrice = chooseAxis(priceEvidence, "unknown");
  const selectedRate = chooseAxis(rateEvidence, "unknown");
  const source =
    sourceRank(selectedPrice.source) >= sourceRank(selectedRate.source)
      ? selectedPrice.source
      : selectedRate.source;
  const taxAmountResolution = taxAmountDecision(input);
  const taxAmount = taxAmountResolution.decision;
  const { reasons, status } = resolveDecisionDiagnostics({
    input,
    selectedPrice,
    selectedRate,
    priceEvidence,
    rateEvidence,
    reconciliation,
    position,
    taxAmountResolution,
  });
  const candidates = buildDecisionCandidates({
    selectedPrice,
    selectedRate,
    source,
    status,
    reasons,
    priceEvidence,
    rateEvidence,
  });

  return {
    ...candidates[0]!,
    evidence: [...candidates[0]!.evidence, ...(position ? ["position:tax_footer"] : [])],
    candidates,
    taxAmount,
  };
}
