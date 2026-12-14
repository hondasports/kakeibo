import { ConvexError } from "convex/values";
import type { AiExpenseDraftFields } from "../../domain/aiExpenseDrafts/aiExpenseDraft";
import {
  buildRegistrationPatchFields,
  dedupeDraftIds,
  getReadyDraftRegistrationErrorMessage,
  isAlreadyRegistered,
  validateReadyDraftForRegistration,
} from "../../domain/aiExpenseDrafts/registration";
import {
  buildDraftRegistrationItems,
  resolveRegistrationMode,
} from "../../domain/aiExpenseDrafts/registrationItems";
import type { UsecaseGroupContext } from "../context";
import { toConvexError } from "../errors";
import type { AiExpenseDraftDeps } from "./deps";
import { loadDraftInGroup } from "./loadDraftInGroup";

type RegisterReadyDraftsAsExpenseEntriesResult = {
  registeredDraftIds: string[];
  createdExpenseEntryIds: string[];
  alreadyRegisteredDraftIds: string[];
};

/** 登録対象がないときの空結果を返す。 */
function emptyRegistrationResult(): RegisterReadyDraftsAsExpenseEntriesResult {
  return {
    registeredDraftIds: [],
    createdExpenseEntryIds: [],
    alreadyRegisteredDraftIds: [],
  };
}

/** 指定idの下書きをgroup境界つきで読み込む。 */
async function loadRegistrationDrafts(
  ctx: UsecaseGroupContext,
  deps: Pick<AiExpenseDraftDeps, "drafts">,
  draftIds: string[],
) {
  return Promise.all(
    draftIds.map(async (draftId) => {
      const fields = await loadDraftInGroup(deps.drafts, ctx.groupId, draftId);
      return fields;
    }),
  );
}

/** 登録済み下書きを除き、ready条件を満たす登録対象だけへ分ける。 */
function partitionDraftsForRegistration(drafts: AiExpenseDraftFields[]) {
  const draftsToRegister: AiExpenseDraftFields[] = [];
  const alreadyRegisteredDraftIds: string[] = [];

  for (const fields of drafts) {
    if (isAlreadyRegistered(fields)) {
      alreadyRegisteredDraftIds.push(fields.id!);
      continue;
    }
    const result = validateReadyDraftForRegistration(fields);
    if (!result.success) {
      throw new ConvexError(getReadyDraftRegistrationErrorMessage(result.error));
    }
    draftsToRegister.push(fields);
  }
  return { alreadyRegisteredDraftIds, draftsToRegister };
}

/** 下書きごとの明細を支出エントリへ照合登録する。 */
async function reconcileDraftsToExpenseEntries(
  ctx: UsecaseGroupContext,
  deps: Pick<AiExpenseDraftDeps, "draftItems" | "expenseEntryReconcile">,
  draftsToRegister: AiExpenseDraftFields[],
) {
  const createdExpenseEntryIds: string[] = [];
  const registeredCategoryIds = new Map<string, string[]>();

  for (const draft of draftsToRegister) {
    const items = await deps.draftItems.listByDraftAsc(ctx.groupId, draft.id!);

    let itemsToRegister;
    try {
      itemsToRegister = buildDraftRegistrationItems(draft, items);
    } catch (err) {
      throw toConvexError(err);
    }
    registeredCategoryIds.set(draft.id!, [
      ...new Set(itemsToRegister.map((item) => item.categoryId)),
    ]);

    const entryIds = await deps.expenseEntryReconcile.reconcile({
      draft,
      groupId: ctx.groupId,
      userId: ctx.userId,
      items: itemsToRegister,
      now: Date.now(),
    });
    createdExpenseEntryIds.push(...entryIds);
  }
  return { createdExpenseEntryIds, registeredCategoryIds };
}

/** 登録済み下書きへ登録結果metadataを保存する。 */
async function markDraftsAsRegistered(
  deps: Pick<AiExpenseDraftDeps, "drafts">,
  draftsToRegister: AiExpenseDraftFields[],
  registeredCategoryIds: Map<string, string[]>,
) {
  const now = Date.now();
  await Promise.all(
    draftsToRegister.map((draft) =>
      deps.drafts.patch(draft.id!, {
        status: "registered",
        ...buildRegistrationPatchFields({
          destination: "expense_entries",
          registrationMode: resolveRegistrationMode(draft),
          amountYen: draft.amountYen!,
          date: draft.date!,
          categoryIds: registeredCategoryIds.get(draft.id!) ?? [],
          registeredAt: now,
        }),
        // 登録に成功したので自動登録の失敗理由は残さない（手動登録でも同じ経路で消す）。
        autoRegistrationError: undefined,
        updatedAt: now,
      }),
    ),
  );
}

/** ready 状態の下書きを支出エントリへ登録する。 */
export async function registerReadyDraftsAsExpenseEntries(
  ctx: UsecaseGroupContext,
  deps: Pick<AiExpenseDraftDeps, "drafts" | "draftItems" | "expenseEntryReconcile">,
  args: { draftIds: string[] },
): Promise<RegisterReadyDraftsAsExpenseEntriesResult> {
  const uniqueDraftIds = dedupeDraftIds(args.draftIds);
  if (uniqueDraftIds.length === 0) {
    return emptyRegistrationResult();
  }

  const drafts = await loadRegistrationDrafts(ctx, deps, uniqueDraftIds);
  const { alreadyRegisteredDraftIds, draftsToRegister } = partitionDraftsForRegistration(drafts);
  const { createdExpenseEntryIds, registeredCategoryIds } = await reconcileDraftsToExpenseEntries(
    ctx,
    deps,
    draftsToRegister,
  );
  await markDraftsAsRegistered(deps, draftsToRegister, registeredCategoryIds);

  return {
    registeredDraftIds: draftsToRegister.map((draft) => draft.id!),
    createdExpenseEntryIds,
    alreadyRegisteredDraftIds,
  };
}
