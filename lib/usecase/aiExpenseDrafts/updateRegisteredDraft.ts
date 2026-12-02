import { DRAFT_JUDGMENT_ITEM_LIMIT } from "../../domain/aiExpenseDrafts/judgmentItemWindow";
import { getReviewItemReplaceErrorMessage } from "../../domain/aiExpenseDrafts/reviewItemReplace";
import { ConvexError } from "convex/values";
import {
  AiExpenseDraft,
  type AiExpenseDraftFields,
} from "../../domain/aiExpenseDrafts/aiExpenseDraft";
import type { DraftReviewItemInput } from "../../domain/aiExpenseDrafts/aiExpenseDraftItem";
import { applyRecordPatch } from "../../domain/common/recordPatch";
import {
  buildRegistrationPatchFields,
  resolveRegisteredAt,
} from "../../domain/aiExpenseDrafts/registration";
import { buildDraftRegistrationItems } from "../../domain/aiExpenseDrafts/registrationItems";
import type { AiExpenseRegistrationMode } from "../../domain/aiExpenseDrafts/receiptDataContract";
import { validatePositiveCategoryTotals } from "../../domain/aiExpenseDrafts/reviewItems";
import {
  EXPENSE_ENTRY_AMOUNT_MAX,
  EXPENSE_ENTRY_TITLE_MAX_LENGTH,
  validateExpenseAmount,
  validateExpenseMemo,
  validateExpenseTitle,
} from "../../domain/expenseEntries/expenseEntryItem";
import { resolveReceiptTotal } from "../../domain/receipt/tax/resolveReceiptTotal";
import { isValidIsoDateString } from "../../domain/week/weekDates";
import type { UsecaseGroupContext } from "../context";
import { toConvexError } from "../errors";
import type { AiExpenseDraftDeps } from "./deps";
import { assertActiveCategoryForDraft } from "./assertActiveCategoryForDraft";
import { loadDraftInGroup } from "./loadDraftInGroup";

type UpdateRegisteredDraftUsecaseArgs = {
  draftId: string;
  date: string;
  amountYen: number;
  categoryId: string;
  shopName: string;
  memo?: string;
  registrationMode: AiExpenseRegistrationMode;
  items?: DraftReviewItemInput[];
};

type UpdateRegisteredDraftDeps = Pick<
  AiExpenseDraftDeps,
  | "drafts"
  | "draftItems"
  | "categories"
  | "overrideSnapshots"
  | "itemReplace"
  | "expenseEntryReconcile"
>;

/** registered 済み下書きが履歴から編集できる状態か確認する。 */
async function loadEditableRegisteredDraft(
  ctx: UsecaseGroupContext,
  deps: UpdateRegisteredDraftDeps,
  args: UpdateRegisteredDraftUsecaseArgs,
) {
  const fields = await loadDraftInGroup(deps.drafts, ctx.groupId, args.draftId);
  const draft = AiExpenseDraft.fromPersisted(fields);
  try {
    draft.assertEditableFromHistory();
  } catch (err) {
    throw toConvexError(err);
  }
  return { draft, fields };
}

/** 履歴更新で受け付けた基本入力を検証する。 */
function validateRegisteredDraftUpdateInput(args: UpdateRegisteredDraftUsecaseArgs) {
  if (!isValidIsoDateString(args.date)) {
    throw new ConvexError("Date must be valid");
  }
  const amount = validateExpenseAmount(args.amountYen);
  if (!amount.success) {
    throw new ConvexError(
      amount.error === "too_large"
        ? `Amount must be ${EXPENSE_ENTRY_AMOUNT_MAX} yen or less`
        : "Amount must be a positive integer",
    );
  }
  const title = validateExpenseTitle(args.shopName);
  if (!title.success) {
    throw new ConvexError(
      title.error === "too_long"
        ? `Shop name must be ${EXPENSE_ENTRY_TITLE_MAX_LENGTH} characters or less`
        : "Shop name is required",
    );
  }
  const memo = validateExpenseMemo(args.memo);
  if (!memo.success) {
    throw new ConvexError("Memo must be 500 characters or less");
  }
  return { memoValue: memo.memo, shopName: title.title };
}

/** 既存明細を判定可能な件数の範囲で読み込む。 */
async function loadExistingDraftItems(
  ctx: UsecaseGroupContext,
  deps: UpdateRegisteredDraftDeps,
  draftId: string,
) {
  const existingItems = await deps.draftItems.listByDraftAsc(
    ctx.groupId,
    draftId,
    DRAFT_JUDGMENT_ITEM_LIMIT + 1,
  );
  if (existingItems.length > DRAFT_JUDGMENT_ITEM_LIMIT) {
    throw new ConvexError(getReviewItemReplaceErrorMessage("existing_items_exceed_window"));
  }
  return existingItems;
}

/** 更新要求に応じて既存明細または置換後明細を返す。 */
async function resolveRegisteredDraftItems({
  args,
  ctx,
  deps,
  existingItems,
  now,
}: {
  args: UpdateRegisteredDraftUsecaseArgs;
  ctx: UsecaseGroupContext;
  deps: UpdateRegisteredDraftDeps;
  existingItems: Awaited<ReturnType<UpdateRegisteredDraftDeps["draftItems"]["listByDraftAsc"]>>;
  now: number;
}) {
  if (args.items !== undefined) {
    if (args.registrationMode === "detailed" && !validatePositiveCategoryTotals(args.items)) {
      throw new ConvexError("Draft category total must be greater than zero");
    }
  }
  // 読み込み済みの下書き・明細を引き回し、persist 側での読み直しを省く。
  return args.items === undefined
    ? existingItems
    : await deps.itemReplace.replaceForReview(
        args.draftId,
        ctx.groupId,
        args.items,
        now,
        existingItems,
      );
}

/** 履歴更新で書き込む下書きフィールドを組み立てる。 */
function buildRegisteredDraftPatch({
  args,
  fields,
  now,
  shopName,
}: {
  args: UpdateRegisteredDraftUsecaseArgs;
  fields: AiExpenseDraftFields;
  now: number;
  shopName: string;
}) {
  return {
    date: args.date,
    amountYen: args.amountYen,
    categoryId: args.categoryId,
    shopName,
    registrationMode: args.registrationMode,
    receiptTotalResolution: resolveReceiptTotal({
      amountYen: args.amountYen,
      source: "user_confirmed",
      confidence: 1,
      supportingCandidates: fields.receiptTotalResolution?.candidates.filter(
        (candidate) => candidate.source !== "user_confirmed",
      ),
      taxSummaries: fields.taxSummaries ?? [],
    }),
    updatedAt: now,
  };
}

/** 下書き本体と override snapshotへ更新内容を保存する。 */
async function persistRegisteredDraftUpdate({
  args,
  deps,
  draftPatch,
  fields,
  items,
  now,
  ctx,
}: {
  args: UpdateRegisteredDraftUsecaseArgs;
  deps: UpdateRegisteredDraftDeps;
  draftPatch: ReturnType<typeof buildRegisteredDraftPatch>;
  fields: AiExpenseDraftFields;
  items: Awaited<ReturnType<typeof resolveRegisteredDraftItems>>;
  now: number;
  ctx: UsecaseGroupContext;
}) {
  await deps.drafts.patch(args.draftId, draftPatch);
  const patchedDraft = applyRecordPatch(
    fields as unknown as Record<string, unknown>,
    draftPatch,
  ) as unknown as AiExpenseDraftFields;
  const updated = await deps.overrideSnapshots.persist({
    draftId: args.draftId,
    groupId: ctx.groupId,
    fields: [
      "date",
      "amountYen",
      "categoryId",
      "shopName",
      "registrationMode",
      "receiptTotalResolution",
      ...(args.items === undefined ? [] : ["items"]),
    ],
    updatedAt: now,
    draft: patchedDraft,
    items,
  });
  return updated;
}

/** 支出エントリへ登録する明細を組み立てる。 */
function buildValidRegistrationItems(
  updated: Awaited<ReturnType<typeof persistRegisteredDraftUpdate>>,
  items: Awaited<ReturnType<typeof resolveRegisteredDraftItems>>,
) {
  try {
    return buildDraftRegistrationItems(updated, items);
  } catch (err) {
    throw toConvexError(err);
  }
}

/** 更新内容を紐づく支出エントリへリコンサイルする。 */
async function reconcileRegisteredExpenseEntries({
  args,
  ctx,
  deps,
  memoValue,
  now,
  registrationItems,
  updated,
}: {
  args: UpdateRegisteredDraftUsecaseArgs;
  ctx: UsecaseGroupContext;
  deps: UpdateRegisteredDraftDeps;
  memoValue: string | undefined;
  now: number;
  registrationItems: ReturnType<typeof buildValidRegistrationItems>;
  updated: Awaited<ReturnType<typeof persistRegisteredDraftUpdate>>;
}) {
  return deps.expenseEntryReconcile.reconcile({
    draft: updated,
    groupId: ctx.groupId,
    userId: ctx.userId,
    items: registrationItems,
    ...(args.memo === undefined ? {} : { memoUpdate: { value: memoValue } }),
    now,
  });
}

/** 下書きを registered 状態の最新情報へ戻す。 */
async function markDraftRegistered({
  args,
  deps,
  fields,
  now,
  registrationItems,
}: {
  args: UpdateRegisteredDraftUsecaseArgs;
  deps: UpdateRegisteredDraftDeps;
  fields: AiExpenseDraftFields;
  now: number;
  registrationItems: ReturnType<typeof buildValidRegistrationItems>;
}) {
  await deps.drafts.patch(args.draftId, {
    status: "registered",
    ...buildRegistrationPatchFields({
      destination: "expense_entries",
      registrationMode: args.registrationMode,
      amountYen: args.amountYen,
      date: args.date,
      categoryIds: [...new Set(registrationItems.map((item) => item.categoryId))],
      registeredAt: resolveRegisteredAt(fields, now),
    }),
    updatedAt: now,
  });
}

/** registered 済み下書きを履歴から更新し、紐づく支出エントリへリコンサイルする。 */
export async function updateRegisteredAiExpenseDraft(
  ctx: UsecaseGroupContext,
  deps: UpdateRegisteredDraftDeps,
  args: UpdateRegisteredDraftUsecaseArgs,
): Promise<{ draftId: string; expenseEntryIds: string[] }> {
  const { fields } = await loadEditableRegisteredDraft(ctx, deps, args);
  const input = validateRegisteredDraftUpdateInput(args);
  await assertActiveCategoryForDraft(deps.categories, args.categoryId, ctx.groupId);
  const existingItems = await loadExistingDraftItems(ctx, deps, args.draftId);
  const now = Date.now();
  const items = await resolveRegisteredDraftItems({ args, ctx, deps, existingItems, now });
  const draftPatch = buildRegisteredDraftPatch({
    args,
    fields,
    now,
    shopName: input.shopName,
  });
  const updated = await persistRegisteredDraftUpdate({
    args,
    deps,
    draftPatch,
    fields,
    items,
    now,
    ctx,
  });
  const registrationItems = buildValidRegistrationItems(updated, items);
  const expenseEntryIds = await reconcileRegisteredExpenseEntries({
    args,
    ctx,
    deps,
    memoValue: input.memoValue,
    now,
    registrationItems,
    updated,
  });
  await markDraftRegistered({ args, deps, fields, now, registrationItems });
  return { draftId: args.draftId, expenseEntryIds };
}
