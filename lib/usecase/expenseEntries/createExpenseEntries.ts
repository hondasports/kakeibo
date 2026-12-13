import { ConvexError } from "convex/values";
import { ExpenseEntry } from "../../domain/expenseEntries/expenseEntry";
import type { ExpenseEntryRepository } from "../../domain/expenseEntries/expenseEntryRepository";
import type { CategoryRepository } from "../../domain/categories/categoryRepository";
import { SourceDocument } from "../../domain/sourceDocuments/sourceDocument";
import type { SourceDocumentRepository } from "../../domain/sourceDocuments/sourceDocumentRepository";
import { MAX_EXPENSE_ENTRY_ITEMS } from "../../domain/expenseEntries/expenseEntryItem";
import { isValidIsoDateString } from "../../domain/week/weekDates";
import { assertUsableCategory } from "../categories/assertUsableCategory";
import type { UsecaseGroupContext } from "../context";
import { toConvexError } from "../errors";

type CreateExpenseEntriesUsecaseArgs = {
  date: string;
  shopName?: string;
  sourceAmountYen?: number;
  sourceDocumentId?: string;
  items: Array<{
    categoryId: string;
    amountYen: number;
    title: string;
    memo?: string;
  }>;
};

type CreateExpenseEntriesDeps = {
  expenseEntries: ExpenseEntryRepository;
  sourceDocuments: SourceDocumentRepository;
  categories: CategoryRepository;
};

/** 日付形式と明細件数の事前条件を検証する。 */
function validateCreateExpenseEntriesArgs(args: CreateExpenseEntriesUsecaseArgs) {
  // items が空でも sourceDocument / エントリへ書き込むため、先に日付を検証する
  if (!isValidIsoDateString(args.date)) {
    throw new ConvexError("Date must be a valid YYYY-MM-DD value");
  }

  if (args.items.length > MAX_EXPENSE_ENTRY_ITEMS) {
    throw new ConvexError(
      `At most ${MAX_EXPENSE_ENTRY_ITEMS} expense items can be created at once`,
    );
  }
}

/** 既存sourceDocumentが存在し現在groupへ属することを確認する。 */
async function assertUsableExistingSourceDocument(
  deps: CreateExpenseEntriesDeps,
  groupId: string,
  sourceDocumentId: string,
) {
  const existing = await deps.sourceDocuments.findById(sourceDocumentId);
  if (existing === null) {
    throw new ConvexError("Source document not found");
  }
  if (!SourceDocument.fromPersisted(existing).belongsToGroup(groupId)) {
    throw new ConvexError("Source document does not belong to the current group");
  }
}

/** 店舗名がある手動入力なら原本sourceDocumentを作る。 */
async function createManualSourceDocumentIfNeeded(
  ctx: UsecaseGroupContext,
  deps: CreateExpenseEntriesDeps,
  args: CreateExpenseEntriesUsecaseArgs,
  now: number,
) {
  if (args.sourceDocumentId !== undefined || !args.shopName?.trim()) {
    return args.sourceDocumentId;
  }

  let sourceDocument: SourceDocument;
  try {
    sourceDocument = SourceDocument.createManual(
      {
        groupId: ctx.groupId,
        date: args.date,
        shopName: args.shopName,
        sourceAmountYen: args.sourceAmountYen,
        itemsTotalAmountYen: args.items.reduce((sum, item) => sum + item.amountYen, 0),
      },
      now,
    );
  } catch (err) {
    throw toConvexError(err);
  }
  return await deps.sourceDocuments.insert(sourceDocument.toInsertFields());
}

/** 1件の手動支出entry entityを作る。 */
function createManualExpenseEntry(
  ctx: UsecaseGroupContext,
  args: CreateExpenseEntriesUsecaseArgs,
  item: CreateExpenseEntriesUsecaseArgs["items"][number],
  sourceDocumentId: string | undefined,
  now: number,
) {
  try {
    return ExpenseEntry.createManualExpense(
      {
        groupId: ctx.groupId,
        createdByUserId: ctx.userId,
        sourceDocumentId,
        date: args.date,
        amountYen: item.amountYen,
        categoryId: item.categoryId,
        title: item.title,
        memo: item.memo,
      },
      now,
    );
  } catch (err) {
    throw toConvexError(err);
  }
}

/**
 * 手動入力の支出エントリをまとめて作成する。
 * shopName が指定され sourceDocumentId が無い場合は sourceDocuments に原本を先に作る。
 */
export async function createExpenseEntries(
  ctx: UsecaseGroupContext,
  deps: CreateExpenseEntriesDeps,
  args: CreateExpenseEntriesUsecaseArgs,
): Promise<string[]> {
  validateCreateExpenseEntriesArgs(args);
  if (args.sourceDocumentId !== undefined) {
    await assertUsableExistingSourceDocument(deps, ctx.groupId, args.sourceDocumentId);
  }

  const now = Date.now();
  const sourceDocumentId = await createManualSourceDocumentIfNeeded(ctx, deps, args, now);
  const expenseEntryIds: string[] = [];

  for (const item of args.items) {
    const entry = createManualExpenseEntry(ctx, args, item, sourceDocumentId, now);
    await assertUsableCategory(deps.categories, item.categoryId, ctx.groupId);
    expenseEntryIds.push(await deps.expenseEntries.insert(entry.toInsertFields()));
  }
  return expenseEntryIds;
}
