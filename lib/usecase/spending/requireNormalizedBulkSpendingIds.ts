import { ConvexError } from "convex/values";
import {
  MAX_BULK_SPENDING_SELECTION,
  normalizeBulkSpendingIds,
} from "../../domain/spending/bulkSpending";

/** 一括操作対象のID集合を正規化し、不正ならConvexErrorに変換する。 */
export function requireNormalizedBulkSpendingIds(args: {
  expenseEntryIds: string[];
  receiptIds: string[];
}) {
  const normalized = normalizeBulkSpendingIds(args);
  if (!normalized.success) {
    if (normalized.error === "empty") {
      throw new ConvexError("At least one spending record id is required");
    }
    throw new ConvexError(
      `At most ${MAX_BULK_SPENDING_SELECTION} spending records can be updated at once`,
    );
  }
  return normalized.data;
}
