/**
 * 支出一括操作のハンドラグルー。
 * 認証・依存構築だけを行い、業務ロジックは lib/usecase/spending に委譲する。
 */
import type { MutationCtx } from "../../../convex/_generated/server";
import type { Id } from "../../../convex/_generated/dataModel";
import { requireGroupMembership } from "../../../convex/groups/membership";
import { bulkUpdateSpendingCategories } from "../../usecase/spending/bulkUpdateSpendingCategories";
import { bulkDeleteSpendingRecords } from "../../usecase/spending/bulkDeleteSpendingRecords";
import { createExpenseEntryRepository } from "../expenseEntries/expenseEntryRepository";
import { createReceiptRepository } from "../receipts/receiptRepository";
import { createCategoryRepository } from "../categories/categoryRepository";
import { createSpendingAuditLogger } from "./spendingAuditLogger";

type BulkSpendingIdArgs = {
  expenseEntryIds: Id<"expenseEntries">[];
  receiptIds: Id<"receipts">[];
};

function buildDeps(ctx: Pick<MutationCtx, "db">) {
  return {
    expenseEntries: createExpenseEntryRepository(ctx),
    receipts: createReceiptRepository(ctx),
    categories: createCategoryRepository(ctx),
    auditLog: createSpendingAuditLogger(ctx),
  };
}

export async function bulkUpdateSpendingCategoriesHandler(
  ctx: Pick<MutationCtx, "auth" | "db">,
  args: BulkSpendingIdArgs & { categoryId: Id<"categories"> },
): Promise<{ updatedCount: number }> {
  const { groupId, userId } = await requireGroupMembership(ctx);
  return await bulkUpdateSpendingCategories({ groupId, userId }, buildDeps(ctx), args);
}

export async function bulkDeleteSpendingRecordsHandler(
  ctx: Pick<MutationCtx, "auth" | "db">,
  args: BulkSpendingIdArgs,
): Promise<{ deletedCount: number }> {
  const { groupId, userId } = await requireGroupMembership(ctx);
  return await bulkDeleteSpendingRecords({ groupId, userId }, buildDeps(ctx), args);
}
