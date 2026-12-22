import { DRAFT_JUDGMENT_ITEM_LIMIT } from "../../domain/aiExpenseDrafts/judgmentItemWindow";
import { getReviewItemReplaceErrorMessage } from "../../domain/aiExpenseDrafts/reviewItemReplace";
import { ConvexError } from "convex/values";
import {
  AiExpenseDraft,
  type AiExpenseDraftFields,
} from "../../domain/aiExpenseDrafts/aiExpenseDraft";
import type { AiExpenseDraftItemFields } from "../../domain/aiExpenseDrafts/aiExpenseDraftItem";
import type { AiExpenseDraftReadRepository } from "../../domain/aiExpenseDrafts/aiExpenseDraftRepository";
import type { AiExpenseDraftItemReadRepository } from "../../domain/aiExpenseDrafts/aiExpenseDraftItemRepository";
import type {
  DraftOverrideSnapshotService,
  DraftTaxInterpretationService,
} from "../../domain/aiExpenseDrafts/draftWorkflowServices";
import { TAX_REINTERPRETATION_OVERRIDE_FIELDS } from "../../domain/aiExpenseDrafts/receiptDataContract";
import type { AmountBasis, TaxRatePercent } from "../../domain/receipt/tax/types";
import type { UsecaseGroupContext } from "../context";
import { toConvexError } from "../errors";
import { loadDraftInGroup } from "./loadDraftInGroup";

type UpdateDraftItemTaxOverridesUsecaseArgs = {
  draftId: string;
  itemId: string;
  taxRatePercent?: TaxRatePercent | null;
  amountBasis?: AmountBasis;
};

/** 明細単位の税オーバーライドを適用し、税解釈を再計算して永続化する。 */
export async function updateDraftItemTaxOverrides(
  ctx: Pick<UsecaseGroupContext, "groupId">,
  deps: {
    drafts: AiExpenseDraftReadRepository;
    draftItems: AiExpenseDraftItemReadRepository;
    taxInterpretation: DraftTaxInterpretationService;
    overrideSnapshots: DraftOverrideSnapshotService;
  },
  args: UpdateDraftItemTaxOverridesUsecaseArgs,
): Promise<{ draft: AiExpenseDraftFields; items: AiExpenseDraftItemFields[] }> {
  // 税内訳が無い下書きでも明細単位の補正は受け付ける。金額・サマリ欠落の判定は
  // persistInterpretation 内の validateTaxInterpretationEligibility に委譲する。
  const draft = await loadEditableDraft(deps, ctx.groupId, args.draftId);

  const items = await deps.draftItems.listByDraftAsc(
    ctx.groupId,
    args.draftId,
    DRAFT_JUDGMENT_ITEM_LIMIT + 1,
  );
  if (items.length > DRAFT_JUDGMENT_ITEM_LIMIT)
    throw new ConvexError(getReviewItemReplaceErrorMessage("existing_items_exceed_window"));
  const itemIndex = items.findIndex((item) => item.id === args.itemId);
  if (itemIndex < 0) {
    throw new ConvexError("AI expense draft item not found");
  }

  // 読み込み済みの下書き・明細を引き回し、persist 側での読み直しを省く。
  const result = await deps.taxInterpretation.persistInterpretation({
    draftId: args.draftId,
    groupId: ctx.groupId,
    draft: draft.persisted,
    items,
    override: {
      itemIndex,
      taxRatePercent: args.taxRatePercent,
      amountBasis: args.amountBasis,
    },
  });
  const updatedDraft = await deps.overrideSnapshots.persist({
    draftId: args.draftId,
    groupId: ctx.groupId,
    fields: [...TAX_REINTERPRETATION_OVERRIDE_FIELDS],
    draft: result.draft,
    items: result.items,
  });
  return { ...result, draft: updatedDraft };
}

/**
 * 税系ユースケース共通の読み込み＋編集可否ガード。
 * 存在しない・他グループ→not found、registered→cannot be edited、
 * needs_review/ready 以外→cannot be edited。
 */
export async function loadEditableDraft(
  deps: { drafts: AiExpenseDraftReadRepository },
  groupId: string,
  draftId: string,
): Promise<AiExpenseDraft> {
  const fields = await loadDraftInGroup(deps.drafts, groupId, draftId);
  const draft = AiExpenseDraft.fromPersisted(fields);
  try {
    draft.assertEditableFromQueue();
  } catch (err) {
    throw toConvexError(err);
  }
  return draft;
}
