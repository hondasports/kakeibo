import type {
  ExtractedTaxSummary,
  TaxMode,
  TaxSummaryConsistency,
  TaxSummaryConsistencyReason,
  TaxSummaryConsistencyStatus,
} from "./types";
import { distinctTaxSummaryAmounts } from "./taxAmountBasis";

type ReconcileTaxSummaryArgs = {
  amountYen?: number;
  summary: ExtractedTaxSummary;
};

type ResolvedMode = Extract<TaxMode, "included" | "external">;

function resolveReason(reason: ResolvedMode): TaxSummaryConsistencyReason {
  return reason === "included" ? "reconciled_to_included" : "reconciled_to_external";
}

function matchingModes(
  taxableAmountYen: number,
  taxYen: number,
  expectedAmount: number | undefined,
): ResolvedMode[] {
  if (expectedAmount === undefined) return [];
  const modes: ResolvedMode[] = [];
  if (taxableAmountYen === expectedAmount) modes.push("included");
  if (taxableAmountYen + taxYen === expectedAmount) modes.push("external");
  return modes;
}

function modeFromBasis(basis: ExtractedTaxSummary["taxableAmountBasis"]): ResolvedMode | undefined {
  if (basis === "tax_included") return "included";
  if (basis === "tax_excluded") return "external";
  return undefined;
}

function basisFromMode(mode: ResolvedMode): ExtractedTaxSummary["taxableAmountBasis"] {
  return mode === "included" ? "tax_included" : "tax_excluded";
}

/**
 * AIが mode または basis の片方だけを確定できた場合に、印字された税込合計との
 * 算術が矛盾しない範囲で欠けた側を補完する。明示値の食い違いは、算術で一意に決まる場合だけ修正する。
 */
function canonicalizeTaxSummaryDeclaration(
  summary: ExtractedTaxSummary,
  amountYen?: number,
): ExtractedTaxSummary {
  const expectedAmount = summary.taxIncludedAmountYen ?? amountYen;
  const modes = matchingModes(summary.taxableAmountYen, summary.taxYen, expectedAmount);
  const declaredMode =
    summary.taxMode === "included" || summary.taxMode === "external" ? summary.taxMode : undefined;
  const basisMode = modeFromBasis(summary.taxableAmountBasis);
  const canInferMode = summary.taxMode === "unknown";

  if (declaredMode && basisMode && declaredMode !== basisMode) {
    const consistency = reconcileTaxSummary({ summary, amountYen });
    if (consistency.status === "verified" && modes.length === 1) {
      return { ...summary, taxMode: modes[0], taxableAmountBasis: basisFromMode(modes[0]) };
    }
  }

  if (declaredMode && !basisMode && expectedAmount !== undefined && modes.includes(declaredMode)) {
    return { ...summary, taxableAmountBasis: basisFromMode(declaredMode) };
  }
  if (canInferMode && basisMode && expectedAmount !== undefined && modes.includes(basisMode)) {
    return { ...summary, taxMode: basisMode };
  }
  if (canInferMode && !basisMode && modes.length === 1) {
    return {
      ...summary,
      taxMode: modes[0],
      taxableAmountBasis: basisFromMode(modes[0]),
    };
  }
  return summary;
}

export function canonicalTaxSummaryStatus(
  status: TaxSummaryConsistencyStatus | undefined,
): "verified" | "ambiguous" | "contradictory" | undefined {
  if (status === undefined) return undefined;
  if (status === "coherent") return "verified";
  if (status === "reconcilable") return "ambiguous";
  if (status === "conflicting") return "contradictory";
  return status;
}

export function isVerifiedTaxSummaryStatus(
  status: TaxSummaryConsistencyStatus | undefined,
): boolean {
  return canonicalTaxSummaryStatus(status) === "verified";
}

type TaxSummaryReconciliationContext = {
  amountYen?: number;
  basisMode: ResolvedMode | undefined;
  declaredMode: ResolvedMode | undefined;
  expectedAmount: number | undefined;
  modes: ResolvedMode[];
  summary: ExtractedTaxSummary;
};

/** 税サマリ照合に必要な宣言値と算術候補を導出する。 */
function buildTaxSummaryReconciliationContext({
  amountYen,
  summary,
}: ReconcileTaxSummaryArgs): TaxSummaryReconciliationContext {
  const expectedAmount = amountYen ?? summary.taxIncludedAmountYen;
  return {
    amountYen,
    basisMode: modeFromBasis(summary.taxableAmountBasis),
    declaredMode:
      summary.taxMode === "included" || summary.taxMode === "external"
        ? summary.taxMode
        : undefined,
    expectedAmount,
    modes: matchingModes(summary.taxableAmountYen, summary.taxYen, expectedAmount),
    summary,
  };
}

/** 逆転した宣言でも算術が一意なら照合済みとして返す。 */
function reconcileUniqueInvertedDeclaration(
  context: TaxSummaryReconciliationContext,
): TaxSummaryConsistency | undefined {
  const { amountYen, basisMode, declaredMode, modes, summary } = context;
  if (
    declaredMode &&
    basisMode &&
    declaredMode !== basisMode &&
    (amountYen === undefined ||
      summary.taxIncludedAmountYen === undefined ||
      summary.taxIncludedAmountYen === amountYen) &&
    modes.length === 1 &&
    (modes[0] === declaredMode || modes[0] === basisMode)
  ) {
    return { status: "verified", reasons: [resolveReason(modes[0])] };
  }
  return undefined;
}

/** 内税・外税の宣言がbasisと逆なら矛盾として返す。 */
function rejectInvertedDeclaration(
  context: TaxSummaryReconciliationContext,
): TaxSummaryConsistency | undefined {
  const { summary } = context;
  if (summary.taxMode === "included" && summary.taxableAmountBasis === "tax_excluded") {
    return {
      status: "contradictory",
      reasons: ["included_mode_with_tax_excluded_basis", "tax_summary_amount_mismatch"],
    };
  }
  if (summary.taxMode === "external" && summary.taxableAmountBasis === "tax_included") {
    return {
      status: "contradictory",
      reasons: ["external_mode_with_tax_included_basis", "tax_summary_amount_mismatch"],
    };
  }
  return undefined;
}

/** mixed modeを曖昧なサマリとして返す。 */
function resolveMixedTaxMode(
  context: TaxSummaryReconciliationContext,
): TaxSummaryConsistency | undefined {
  return context.summary.taxMode === "mixed"
    ? { status: "ambiguous", reasons: ["mixed_tax_mode"] }
    : undefined;
}

/** modeまたはbasisが欠けたサマリを曖昧なサマリとして返す。 */
function resolvePartialDeclaration(
  context: TaxSummaryReconciliationContext,
): TaxSummaryConsistency | undefined {
  const { basisMode, declaredMode, modes } = context;
  if (declaredMode !== undefined && basisMode !== undefined) return undefined;
  const suggestedMode = modes.length === 1 ? modes[0] : undefined;
  return {
    status: "ambiguous",
    reasons: suggestedMode ? [resolveReason(suggestedMode)] : ["unresolved_tax_summary"],
  };
}

/** modeとbasisの不一致を矛盾として返す。 */
function rejectMismatchedDeclaration(
  context: TaxSummaryReconciliationContext,
): TaxSummaryConsistency | undefined {
  const { basisMode, declaredMode } = context;
  if (declaredMode === undefined || declaredMode === basisMode) return undefined;
  return {
    status: "contradictory",
    reasons: [
      declaredMode === "included"
        ? "included_mode_with_tax_excluded_basis"
        : "external_mode_with_tax_included_basis",
    ],
  };
}

/** 明示された税込合計と支払額の不一致を矛盾として返す。 */
function rejectExplicitAmountMismatch(
  context: TaxSummaryReconciliationContext,
): TaxSummaryConsistency | undefined {
  const { amountYen, summary } = context;
  if (
    amountYen !== undefined &&
    summary.taxIncludedAmountYen !== undefined &&
    summary.taxIncludedAmountYen !== amountYen
  ) {
    return { status: "contradictory", reasons: ["tax_included_amount_mismatch"] };
  }
  return undefined;
}

/** 宣言済みサマリの金額算術を照合する。 */
function reconcileDeclaredAmounts(context: TaxSummaryReconciliationContext): TaxSummaryConsistency {
  const { declaredMode, expectedAmount, modes, summary } = context;
  if (
    declaredMode !== undefined &&
    (expectedAmount === undefined || modes.includes(declaredMode))
  ) {
    return { status: "verified", reasons: [] };
  }

  const reasons: TaxSummaryConsistencyReason[] = ["tax_summary_amount_mismatch"];
  if (modes.length === 1 && declaredMode !== undefined && modes[0] !== declaredMode) {
    reasons.push(resolveReason(modes[0]));
    return { status: "contradictory", reasons };
  }

  return {
    status: summary.taxIncludedAmountYen === undefined ? "ambiguous" : "contradictory",
    reasons,
  };
}

/** 税サマリの宣言と金額算術の一致状態を判定する。 */
export function reconcileTaxSummary(args: ReconcileTaxSummaryArgs): TaxSummaryConsistency {
  const context = buildTaxSummaryReconciliationContext(args);
  return (
    reconcileUniqueInvertedDeclaration(context) ??
    rejectInvertedDeclaration(context) ??
    resolveMixedTaxMode(context) ??
    resolvePartialDeclaration(context) ??
    rejectMismatchedDeclaration(context) ??
    rejectExplicitAmountMismatch(context) ??
    reconcileDeclaredAmounts(context)
  );
}

export function normalizeTaxSummary(
  summary: ExtractedTaxSummary,
  amountYen?: number,
): ExtractedTaxSummary {
  if (
    summary.warnings.includes("contradictory_receipt_tax_evidence") ||
    summary.warnings.includes("unresolved_receipt_tax_evidence")
  ) {
    return {
      ...summary,
      status: summary.warnings.includes("contradictory_receipt_tax_evidence")
        ? "contradictory"
        : "ambiguous",
      reasons: ["unresolved_tax_summary"],
    };
  }
  const canonical = canonicalizeTaxSummaryDeclaration(summary, amountYen);
  const consistency = reconcileTaxSummary({ amountYen, summary: canonical });
  const repairedDeclaration =
    modeFromBasis(summary.taxableAmountBasis) !== undefined &&
    (summary.taxMode === "included" || summary.taxMode === "external") &&
    summary.taxMode !== modeFromBasis(summary.taxableAmountBasis) &&
    (canonical.taxMode !== summary.taxMode ||
      canonical.taxableAmountBasis !== summary.taxableAmountBasis);
  return {
    ...canonical,
    status: consistency.status,
    reasons: repairedDeclaration
      ? reconcileTaxSummary({ amountYen, summary }).reasons
      : consistency.reasons,
  };
}

export function validateTaxSummaryConsistency({
  amountYen,
  taxSummaries,
  resolvableTaxSummaries,
}: {
  amountYen: number;
  taxSummaries: ExtractedTaxSummary[];
  resolvableTaxSummaries?: ExtractedTaxSummary[];
}): ExtractedTaxSummary[] {
  const resolvableSet = new Set(resolvableTaxSummaries ?? taxSummaries);
  const singleResolvable = distinctTaxSummaryAmounts([...resolvableSet]).length === 1;
  return taxSummaries.map((summary) => {
    if (!resolvableSet.has(summary)) {
      return {
        ...summary,
        status: "contradictory" as const,
        reasons: [...new Set([...(summary.reasons ?? []), "unresolved_tax_summary" as const])],
      };
    }
    return normalizeTaxSummary(summary, singleResolvable ? amountYen : undefined);
  });
}
