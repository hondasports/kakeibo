import { DRAFT_JUDGMENT_ITEM_LIMIT } from "../../domain/aiExpenseDrafts/judgmentItemWindow";
import { getReviewItemReplaceErrorMessage } from "../../domain/aiExpenseDrafts/reviewItemReplace";
import type { AiExpenseDraftItemReadRepository } from "../../domain/aiExpenseDrafts/aiExpenseDraftItemRepository";
import { ConvexError } from "convex/values";
import type { AiExpenseDraftFields } from "../../domain/aiExpenseDrafts/aiExpenseDraft";
import type { AiExpenseDraftItemFields } from "../../domain/aiExpenseDrafts/aiExpenseDraftItem";
import type { AmountBasis, TaxRatePercent } from "../../domain/receipt/tax/types";
import {
  deriveBulkTaxSettings,
  getBulkTaxSettingsErrorMessage,
} from "../../domain/aiExpenseDrafts/applyReceiptTaxSettings";
import { TAX_REINTERPRETATION_OVERRIDE_FIELDS } from "../../domain/aiExpenseDrafts/receiptDataContract";
import type { AiExpenseDraftReadRepository } from "../../domain/aiExpenseDrafts/aiExpenseDraftRepository";
import type {
  DraftOverrideSnapshotService,
  DraftTaxInterpretationService,
} from "../../domain/aiExpenseDrafts/draftWorkflowServices";
import type { UsecaseGroupContext } from "../context";
import { toConvexError } from "../errors";
import { loadEditableDraft } from "./updateDraftItemTaxOverrides";

type ApplyReceiptTaxSettingsUsecaseArgs = {
  draftId: string;
  taxRatePercent?: TaxRatePercent | null;
  amountBasis?: AmountBasis;
};

/** 単一税率のレシートへ一括で税設定を適用し、税解釈を再計算して永続化する。 */
export async function applyReceiptTaxSettings(
  ctx: Pick<UsecaseGroupContext, "groupId">,
  deps: {
    drafts: AiExpenseDraftReadRepository;
    draftItems: AiExpenseDraftItemReadRepository;
    taxInterpretation: DraftTaxInterpretationService;
    overrideSnapshots: DraftOverrideSnapshotService;
  },
  args: ApplyReceiptTaxSettingsUsecaseArgs,
): Promise<{ draft: AiExpenseDraftFields; items: AiExpenseDraftItemFields[] }> {
  const draft = await loadEditableDraft(deps, ctx.groupId, args.draftId);
  const bulkOverride = deriveBulkOverrideOrThrow(draft, args);
  const items = await loadItemsWithinWindow(deps, ctx.groupId, args.draftId);
  const result = await deps.taxInterpretation.persistInterpretation({
    draftId: args.draftId,
    groupId: ctx.groupId,
    draft: draft.persisted,
    items,
    bulkUnresolvedOverride: bulkOverride,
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

type ApplySettingsArgs = {
  taxRatePercent?: TaxRatePercent | null;
  amountBasis?: AmountBasis;
};
type EditableDraft = Awaited<ReturnType<typeof loadEditableDraft>>;

/** 単一税サマリ前提を検証し、一括適用する税率・価格区分を導出する。 */
function deriveBulkOverrideOrThrow(
  draft: EditableDraft,
  args: ApplySettingsArgs,
): { taxRatePercent: TaxRatePercent; amountBasis: AmountBasis } {
  try {
    draft.assertHasTaxInterpretationBasis();
  } catch (err) {
    throw toConvexError(err);
  }

  const taxSummaries = draft.persisted.taxSummaries!;
  if (taxSummaries.length !== 1) {
    throw new ConvexError("Bulk tax settings require a single tax summary");
  }

  const settingsResult = deriveBulkTaxSettings({
    summary: taxSummaries[0],
    taxRatePercent: args.taxRatePercent ?? undefined,
    amountBasis: args.amountBasis,
  });
  if (!settingsResult.success) {
    throw new ConvexError(getBulkTaxSettingsErrorMessage(settingsResult.error));
  }
  return {
    taxRatePercent: settingsResult.taxRatePercent as TaxRatePercent,
    amountBasis: settingsResult.amountBasis,
  };
}

type ApplySettingsDeps = {
  draftItems: AiExpenseDraftItemReadRepository;
};

/** 判定ウィンドウ上限+1件まで明細を読み、上限超過ならConvexErrorを投げる。 */
async function loadItemsWithinWindow(
  deps: ApplySettingsDeps,
  groupId: string,
  draftId: string,
): Promise<AiExpenseDraftItemFields[]> {
  const items = await deps.draftItems.listByDraftAsc(
    groupId,
    draftId,
    DRAFT_JUDGMENT_ITEM_LIMIT + 1,
  );
  if (items.length > DRAFT_JUDGMENT_ITEM_LIMIT)
    throw new ConvexError(getReviewItemReplaceErrorMessage("existing_items_exceed_window"));
  return items;
}
