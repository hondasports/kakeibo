import { ConvexError } from "convex/values";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import type { MutationCtx } from "../../../convex/_generated/server";
import {
  planExpenseEntryReconciliation,
  ReconcileExpenseEntriesDomainError,
} from "../../domain/aiExpenseDrafts/reconcileExpenseEntriesPlan";
import type { AiExpenseRegistrationMode } from "../../domain/aiExpenseDrafts/receiptDataContract";
import type { DraftRegistrationItem } from "../../domain/aiExpenseDrafts/registrationItems";
import { assertUsableCategory } from "../../usecase/categories/assertUsableCategory";
import { createCategoryRepository } from "../categories/categoryRepository";

export {
  buildDraftRegistrationItems,
  resolveRegistrationMode,
} from "../../domain/aiExpenseDrafts/registrationItems";

type RegistrationItem = DraftRegistrationItem;

/**
 * 下書きに紐づく支出エントリを upsert/delete で同期する。
 * 既存エントリはカテゴリ一致を優先して再利用し、残りは削除する。
 */
export async function reconcileDraftExpenseEntries(
  ctx: Pick<MutationCtx, "db">,
  args: {
    draft: Doc<"aiExpenseDrafts">;
    groupId: Id<"groups">;
    userId: string;
    items: RegistrationItem[];
    memoUpdate?: { value?: string };
    now: number;
  },
): Promise<Id<"expenseEntries">[]> {
  const existing = await ctx.db
    .query("expenseEntries")
    .withIndex("by_group_id_and_ai_expense_draft_id", (q) =>
      q.eq("groupId", args.groupId).eq("aiExpenseDraftId", args.draft._id),
    )
    .take(101);

  const plan = planReconciliationOrThrow(args, existing);
  const resultIds: Id<"expenseEntries">[] = [];
  const categories = createCategoryRepository(ctx);
  for (const op of plan.ops) {
    await assertUsableCategory(categories, op.categoryId, args.groupId);
    resultIds.push(await applyReconciliationOp(ctx, op));
  }

  for (const entryId of plan.deleteIds) {
    await ctx.db.delete(entryId as Id<"expenseEntries">);
  }
  return resultIds;
}

type ReconcileArgs = {
  draft: Doc<"aiExpenseDrafts">;
  groupId: Id<"groups">;
  userId: string;
  items: RegistrationItem[];
  memoUpdate?: { value?: string };
  now: number;
};
/** 照合planを立てる。domain errorはConvexErrorへ変換し、それ以外はそのまま再送出する。 */
function planReconciliationOrThrow(
  args: ReconcileArgs,
  existing: Doc<"expenseEntries">[],
): ReturnType<typeof planExpenseEntryReconciliation> {
  try {
    return planExpenseEntryReconciliation({
      existing,
      items: args.items,
      draftId: args.draft._id,
      draftDate: args.draft.date!,
      groupId: args.groupId,
      userId: args.userId,
      memoUpdate: args.memoUpdate,
      now: args.now,
    });
  } catch (error) {
    if (error instanceof ReconcileExpenseEntriesDomainError) {
      throw new ConvexError(error.message);
    }
    throw error;
  }
}

type ReconciliationOp = ReturnType<typeof planExpenseEntryReconciliation>["ops"][number];

/** planの1opをpatchまたはinsertで適用し、対象entryのidを返す。
    memoはキーが存在するときだけ出す（undefinedとキー欠如を区別するため）。 */
async function applyReconciliationOp(
  ctx: Pick<MutationCtx, "db">,
  op: ReconciliationOp,
): Promise<Id<"expenseEntries">> {
  if (op.kind === "patch") {
    const { memo, ...rest } = op.fields;
    await ctx.db.patch(op.entryId as Id<"expenseEntries">, {
      ...rest,
      categoryId: op.fields.categoryId as Id<"categories">,
      ...("memo" in op.fields ? { memo } : {}),
    });
    return op.entryId as Id<"expenseEntries">;
  }
  const { memo, ...rest } = op.fields;
  return await ctx.db.insert("expenseEntries", {
    ...rest,
    groupId: op.fields.groupId as Id<"groups">,
    aiExpenseDraftId: op.fields.aiExpenseDraftId as Id<"aiExpenseDrafts">,
    categoryId: op.fields.categoryId as Id<"categories">,
    ...("memo" in op.fields ? { memo } : {}),
  });
}

export type { AiExpenseRegistrationMode };
