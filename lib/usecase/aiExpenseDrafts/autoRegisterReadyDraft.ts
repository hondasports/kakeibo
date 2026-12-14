import {
  AUTO_REGISTRATION_ACTOR_UNAVAILABLE_MESSAGE,
  AUTO_REGISTRATION_CATEGORY_UNAVAILABLE_MESSAGE,
  AUTO_REGISTRATION_MISSING_FIELDS_MESSAGE,
  getAutoRegistrationItemsFailureMessage,
} from "../../domain/aiExpenseDrafts/autoRegistrationError";
import type { AiExpenseDraftFields } from "../../domain/aiExpenseDrafts/aiExpenseDraft";
import {
  isAlreadyRegistered,
  validateReadyDraftForRegistration,
} from "../../domain/aiExpenseDrafts/registration";
import { buildDraftRegistrationItems } from "../../domain/aiExpenseDrafts/registrationItems";
import { checkCategoryUsability } from "../../domain/categories/usability";
import type { UsecaseGroupContext } from "../context";
import type { AiExpenseDraftDeps } from "./deps";
import { loadDraftInGroup } from "./loadDraftInGroup";
import { registerReadyDraftsAsExpenseEntries } from "./registerReadyDraftsAsExpenseEntries";

export type AutoRegisterReadyDraftOutcome =
  | { outcome: "registered" }
  | { outcome: "already_registered" }
  | { outcome: "not_ready" }
  | { outcome: "failed"; reason: string };

type AutoRegisterDeps = Pick<
  AiExpenseDraftDeps,
  "drafts" | "draftItems" | "categories" | "expenseEntryReconcile"
>;

/**
 * ready 状態の下書きを支出エントリへ自動登録する。
 *
 * 事前検証（読み取りと純粋計算だけ）で失敗理由を確定させてから書き込む。
 * 検証に落ちた場合は支出エントリを1件も書かずに下書きへ理由を残し、
 * 検証を通った後の登録処理では失敗を握りつぶさない（予期しない失敗は
 * mutation ごと rollback させ、再試行で冪等に復旧できるようにするため）。
 */
export async function autoRegisterReadyDraft(
  ctx: UsecaseGroupContext,
  deps: AutoRegisterDeps,
  args: {
    draftId: string;
    /** 登録 actor がグループへ登録可能かを呼び出し側の認可境界で確認する。 */
    ensureActor?: () => Promise<void>;
  },
): Promise<AutoRegisterReadyDraftOutcome> {
  const draft = await loadDraftInGroup(deps.drafts, ctx.groupId, args.draftId);
  if (isAlreadyRegistered(draft)) {
    return { outcome: "already_registered" };
  }
  if (draft.status !== "ready") {
    return { outcome: "not_ready" };
  }

  const failureReason = await validateAutoRegistration(ctx, deps, draft, args.ensureActor);
  if (failureReason !== null) {
    await deps.drafts.patch(args.draftId, {
      autoRegistrationError: failureReason,
      updatedAt: Date.now(),
    });
    return { outcome: "failed", reason: failureReason };
  }

  const result = await registerReadyDraftsAsExpenseEntries(ctx, deps, {
    draftIds: [args.draftId],
  });
  if (!result.registeredDraftIds.includes(args.draftId)) {
    // ready・未登録を確認済みなので通常は到達しない。到達した場合は登録せず理由を残す。
    await deps.drafts.patch(args.draftId, {
      autoRegistrationError: AUTO_REGISTRATION_MISSING_FIELDS_MESSAGE,
      updatedAt: Date.now(),
    });
    return { outcome: "failed", reason: AUTO_REGISTRATION_MISSING_FIELDS_MESSAGE };
  }
  return { outcome: "registered" };
}

/** 書き込み前の検証。失敗理由を返し、登録可能なら null を返す。 */
async function validateAutoRegistration(
  ctx: UsecaseGroupContext,
  deps: AutoRegisterDeps,
  draft: AiExpenseDraftFields,
  ensureActor?: () => Promise<void>,
): Promise<string | null> {
  if (ensureActor !== undefined) {
    try {
      await ensureActor();
    } catch {
      return AUTO_REGISTRATION_ACTOR_UNAVAILABLE_MESSAGE;
    }
  }

  const readyValidation = validateReadyDraftForRegistration(draft);
  if (!readyValidation.success) {
    return AUTO_REGISTRATION_MISSING_FIELDS_MESSAGE;
  }

  const items = await deps.draftItems.listByDraftAsc(ctx.groupId, draft.id!);
  let registrationItems;
  try {
    registrationItems = buildDraftRegistrationItems(draft, items);
  } catch (error) {
    return getAutoRegistrationItemsFailureMessage(error);
  }

  // 登録先カテゴリを事前に検証する。書き込み途中での失敗を防ぎ、
  // 失敗理由を下書きへ残せるようにするため（同じ transaction 内なので検証後に変わらない）。
  const categoryIds = [...new Set(registrationItems.map((item) => item.categoryId))];
  for (const categoryId of categoryIds) {
    const category = await deps.categories.findById(categoryId);
    if (!checkCategoryUsability(category, ctx.groupId).usable) {
      return AUTO_REGISTRATION_CATEGORY_UNAVAILABLE_MESSAGE;
    }
  }

  return null;
}
