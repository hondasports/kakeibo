import type { ExpenseEntryRepository } from "../../domain/expenseEntries/expenseEntryRepository";
import type { ReceiptRepository } from "../../domain/receipt/receiptRepository";
import type { CategoryRepository } from "../../domain/categories/categoryRepository";
import type { SpendingAuditLogger } from "../../domain/spending/spendingAuditLogger";
import { BULK_SPENDING_DELETED_ACTION } from "../../domain/spending/bulkSpendingAudit";
import type { UsecaseGroupContext } from "../context";
import { loadValidatedSpendingRecords } from "./loadValidatedSpendingRecords";
import { recordBulkSpendingAudit } from "./recordBulkSpendingAudit";
import { requireNormalizedBulkSpendingIds } from "./requireNormalizedBulkSpendingIds";
import type { BulkSpendingUsecaseArgs } from "./bulkUpdateSpendingCategories";

/** expenseEntries / receipts の横断選択を一括削除する。 */
export async function bulkDeleteSpendingRecords(
  ctx: UsecaseGroupContext,
  deps: {
    expenseEntries: ExpenseEntryRepository;
    receipts: ReceiptRepository;
    categories: CategoryRepository;
    auditLog: SpendingAuditLogger;
  },
  args: BulkSpendingUsecaseArgs,
): Promise<{ deletedCount: number }> {
  const { expenseEntryIds, receiptIds, totalCount } = requireNormalizedBulkSpendingIds(args);

  const records = await loadValidatedSpendingRecords(
    ctx.groupId,
    { expenseEntryIds, receiptIds },
    deps,
  );

  for (const id of expenseEntryIds) {
    await deps.expenseEntries.delete(id);
  }
  for (const id of receiptIds) {
    await deps.receipts.delete(id);
  }

  await recordBulkSpendingAudit(ctx.groupId, ctx.userId, deps, {
    action: BULK_SPENDING_DELETED_ACTION,
    records,
  });

  return { deletedCount: totalCount };
}
