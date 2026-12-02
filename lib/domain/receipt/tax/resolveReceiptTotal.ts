import { EXPENSE_ENTRY_AMOUNT_MAX } from "../../expenseEntries/expenseEntryItem";
import type { ExtractedTaxSummary, ReceiptTotalCandidate, ReceiptTotalResolution } from "./types";
import { distinctTaxSummaryAmounts } from "./taxAmountBasis";

function addCandidate(candidates: ReceiptTotalCandidate[], candidate: ReceiptTotalCandidate) {
  if (
    candidates.some(
      (existing) =>
        existing.amountYen === candidate.amountYen &&
        existing.source === candidate.source &&
        existing.evidence === candidate.evidence,
    )
  ) {
    return;
  }
  candidates.push(candidate);
}

function collectTaxCandidates(
  candidates: ReceiptTotalCandidate[],
  summaries: ExtractedTaxSummary[],
) {
  const distinct = distinctTaxSummaryAmounts(summaries);
  if (distinct.length !== 1) {
    return;
  }
  distinct.forEach((summary, index) => {
    if (summary.taxIncludedAmountYen !== undefined) {
      addCandidate(candidates, {
        amountYen: summary.taxIncludedAmountYen,
        source: "tax_summary_total",
        evidence: `taxSummaries[${index}].taxIncludedAmountYen`,
      });
    }
    if (summary.taxMode === "included" && summary.taxableAmountBasis === "tax_included") {
      addCandidate(candidates, {
        amountYen: summary.taxableAmountYen,
        source: "tax_arithmetic",
        evidence: `taxSummaries[${index}].taxableAmountYen`,
      });
    }
    if (summary.taxMode === "external" && summary.taxableAmountBasis === "tax_excluded") {
      addCandidate(candidates, {
        amountYen: summary.taxableAmountYen + summary.taxYen,
        source: "tax_arithmetic",
        evidence: `taxSummaries[${index}].taxableAmountYen + taxYen`,
      });
    }
  });
}

type ResolveReceiptTotalArgs = {
  amountYen: number | null;
  source?: "explicit_label" | "user_confirmed" | "ai_estimate";
  confidence?: number;
  supportingCandidates?: ReceiptTotalCandidate[];
  taxSummaries: ExtractedTaxSummary[];
};

type ReceiptTotalSource = NonNullable<ResolveReceiptTotalArgs["source"]>;

/** 明示合計・補助候補・税サマリ候補を重複なく集める。 */
function collectReceiptTotalCandidates(
  args: ResolveReceiptTotalArgs,
  source: ReceiptTotalSource,
): ReceiptTotalCandidate[] {
  const candidates: ReceiptTotalCandidate[] = [];
  if (args.amountYen !== null) {
    candidates.push({
      amountYen: args.amountYen,
      source,
      evidence: source === "user_confirmed" ? "review.amountYen" : "extraction.amountYen",
    });
  }
  for (const candidate of args.supportingCandidates ?? []) {
    addCandidate(candidates, candidate);
  }
  collectTaxCandidates(candidates, args.taxSummaries);
  return candidates;
}

/** 支払合計が整数の正円として保存できる範囲か判定する。 */
function receiptTotalIsInvalid(amountYen: number | null): boolean {
  return (
    amountYen === null ||
    !Number.isInteger(amountYen) ||
    amountYen < 1 ||
    amountYen > EXPENSE_ENTRY_AMOUNT_MAX
  );
}

/** 1種類の理由で合計金額を未確定とする解決結果を作る。 */
function ambiguousReceiptTotal(
  args: ResolveReceiptTotalArgs,
  candidates: ReceiptTotalCandidate[],
  reason: string,
): ReceiptTotalResolution {
  return {
    status: "ambiguous",
    protectedAmountYen: args.amountYen,
    candidates,
    reasons: [reason],
  };
}

/** 合計金額を確定とする解決結果を作る。 */
function verifiedReceiptTotal(
  args: ResolveReceiptTotalArgs,
  candidates: ReceiptTotalCandidate[],
  reasons: string[] = [],
): ReceiptTotalResolution {
  return {
    status: "verified",
    protectedAmountYen: args.amountYen,
    candidates,
    reasons,
  };
}

/** 合計金額のsource・信頼度・候補一致から解決状態を判定する。 */
function resolveReceiptTotalResolution(
  args: ResolveReceiptTotalArgs,
  source: ReceiptTotalSource,
  candidates: ReceiptTotalCandidate[],
): ReceiptTotalResolution {
  const distinctAmounts = new Set(candidates.map((candidate) => candidate.amountYen));
  if (receiptTotalIsInvalid(args.amountYen)) {
    return ambiguousReceiptTotal(args, candidates, "receipt_total_missing_or_invalid");
  }
  if (source === "user_confirmed") {
    return verifiedReceiptTotal(
      args,
      candidates,
      distinctAmounts.size > 1 ? ["user_confirmed_total_precedes_tax_candidates"] : [],
    );
  }
  if (source === "ai_estimate") {
    return ambiguousReceiptTotal(args, candidates, "receipt_total_source_unverified");
  }
  if (args.confidence !== undefined && args.confidence < 0.8) {
    return ambiguousReceiptTotal(args, candidates, "receipt_total_low_confidence");
  }
  if (distinctAmounts.size > 1) {
    return ambiguousReceiptTotal(args, candidates, "multiple_receipt_total_candidates");
  }
  return verifiedReceiptTotal(args, candidates);
}

/** 明示・補助・税サマリの候補からレシート支払合計を解決する。 */
export function resolveReceiptTotal(args: ResolveReceiptTotalArgs): ReceiptTotalResolution {
  const source = args.source ?? "ai_estimate";
  const candidates = collectReceiptTotalCandidates(args, source);
  return resolveReceiptTotalResolution(args, source, candidates);
}
