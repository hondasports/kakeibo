import type { ExtractedTaxSummary, InterpretedReceiptItem } from "./types";
import { matchTaxSummaryItems } from "./taxAmountBasis";
import {
  NORMALIZED_AMOUNT_MISMATCH_WARNING,
  missingTaxItemsWarning,
  taxableAmountMismatchWarning,
  unresolvedAmountBasisWarning,
  unresolvedTaxRateWarning,
} from "./warnings";

export function validateConsistency(args: {
  amountYen: number;
  items: InterpretedReceiptItem[];
  taxSummaries: ExtractedTaxSummary[];
}) {
  const warnings: string[] = [];
  args.items.forEach((item, index) => {
    if (item.taxContext.status === "unresolved") {
      if (item.taxRatePercent === null) warnings.push(unresolvedTaxRateWarning(index));
      if (item.amountBasis === "unknown") warnings.push(unresolvedAmountBasisWarning(index));
    }
  });
  for (const summary of args.taxSummaries) {
    if (summary.status === "conflicting") continue;
    const sameRate = args.items.filter(
      (item) =>
        item.taxContext.status === "resolved" && item.taxRatePercent === summary.taxRatePercent,
    );
    if (sameRate.length === 0) {
      warnings.push(missingTaxItemsWarning(summary.taxRatePercent));
    } else if (!matchTaxSummaryItems(summary, sameRate)) {
      warnings.push(taxableAmountMismatchWarning(summary.taxRatePercent));
    }
  }
  if (args.items.reduce((sum, item) => sum + item.normalizedAmountYen, 0) !== args.amountYen) {
    warnings.push(NORMALIZED_AMOUNT_MISMATCH_WARNING);
  }
  return warnings;
}
