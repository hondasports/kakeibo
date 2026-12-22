import { ConvexError } from "convex/values";
import type { MutationCtx } from "../../../convex/_generated/server";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import type {
  BulkUnresolvedTaxOverride,
  DraftTaxOverride,
} from "../../domain/receipt/tax/reinterpretDraftTax";
import type { ReceiptTotalSource } from "../../domain/receipt/tax/types";
import type { AiExpenseDraftReviewReason } from "../../../lib/domain/aiExpenseDrafts/constants";
import type { AiExpenseDraftFields } from "../../../lib/domain/aiExpenseDrafts/aiExpenseDraft";
import type { AiExpenseDraftItemFields } from "../../../lib/domain/aiExpenseDrafts/aiExpenseDraftItem";
import { applyRecordPatch, diffRecordPatch } from "../../../lib/domain/common/recordPatch";
import {
  getTaxInterpretationEligibilityErrorMessage,
  planDraftTaxInterpretation,
  validateTaxInterpretationEligibility,
} from "../../../lib/domain/aiExpenseDrafts/taxInterpretationPlan";
import {
  draftDocToFields,
  draftItemDocToFields,
  draftFieldsToDoc,
  draftItemFieldsToDoc,
} from "./draftRecordMapping";

type PersistDraftTaxInterpretationArgs = {
  draftId: Id<"aiExpenseDrafts">;
  groupId: Id<"groups">;
  /** 既に読み込んだ下書き・明細。渡せば DB 再取得を省略する。 */
  draft?: AiExpenseDraftFields;
  items?: AiExpenseDraftItemFields[];
  preservedNonTaxReasons?: AiExpenseDraftReviewReason[];
  override?: DraftTaxOverride;
  bulkUnresolvedOverride?: BulkUnresolvedTaxOverride;
  receiptTotalSource?: ReceiptTotalSource;
};

type PersistDraftTaxInterpretationResult = {
  draft: Doc<"aiExpenseDrafts">;
  items: Doc<"aiExpenseDraftItems">[];
};

export async function persistDraftTaxInterpretation(
  ctx: MutationCtx,
  args: PersistDraftTaxInterpretationArgs,
): Promise<PersistDraftTaxInterpretationResult> {
  const draftDoc =
    args.draft !== undefined ? draftFieldsToDoc(args.draft) : await ctx.db.get(args.draftId);
  const eligibility = validateTaxInterpretationEligibility(
    draftDoc === null ? null : draftDocToFields(draftDoc),
    args.groupId,
    {
      override: args.override,
      bulkUnresolvedOverride: args.bulkUnresolvedOverride,
    },
  );
  if (!eligibility.success) {
    throw new ConvexError(getTaxInterpretationEligibilityErrorMessage(eligibility.error));
  }

  const items = await loadItemDocs(ctx, args);

  const now = Date.now();
  const plan = planDraftTaxInterpretation(
    eligibility.draft,
    items.map((item) => ({ ...draftItemDocToFields(item), id: item._id })),
    args,
    now,
  );

  const itemDiffByItemId = await applyItemPatchDiffs(ctx, items, plan.itemPatches);
  const updatedDraft = applyDraftPatchLocally(draftDoc, plan.draftPatch);
  const updatedItems = applyItemDiffsLocally(items, itemDiffByItemId);
  const listSummary = plan.listSummary;
  await ctx.db.patch(args.draftId, {
    ...plan.draftPatch,
    receiptInterpretation: plan.draftPatch
      .receiptInterpretation as Doc<"aiExpenseDrafts">["receiptInterpretation"],
    listSummary,
  });
  return { draft: { ...updatedDraft, listSummary }, items: updatedItems };
}

type PersistLoadArgs = {
  draftId: Id<"aiExpenseDrafts">;
  groupId: Id<"groups">;
  items?: AiExpenseDraftItemFields[];
};

/** 明細docを読み込む。引数で fields が渡されていればDB再取得を省略する。 */
async function loadItemDocs(
  ctx: MutationCtx,
  args: PersistLoadArgs,
): Promise<Doc<"aiExpenseDraftItems">[]> {
  if (args.items !== undefined) {
    return args.items.map(draftItemFieldsToDoc);
  }
  return await ctx.db
    .query("aiExpenseDraftItems")
    .withIndex("by_group_id_and_draft_id", (q) =>
      q.eq("groupId", args.groupId).eq("draftId", args.draftId),
    )
    .order("asc")
    .collect();
}

/** planの明細patchを現行docとの差分だけDBへ適用し、itemIdごとの差分を返す。 */
async function applyItemPatchDiffs(
  ctx: MutationCtx,
  items: Doc<"aiExpenseDraftItems">[],
  itemPatches: Array<{ itemId: string; patch: Record<string, unknown> }>,
): Promise<Map<string, Record<string, unknown>>> {
  const itemDocsById = new Map(items.map((item) => [item._id, item]));
  const itemDiffByItemId = new Map<string, Record<string, unknown>>();
  for (const { itemId, patch } of itemPatches) {
    const id = itemId as Id<"aiExpenseDraftItems">;
    const diff = diffRecordPatch(itemDocsById.get(id) ?? {}, patch);
    if (diff !== null) {
      itemDiffByItemId.set(itemId, diff);
      await ctx.db.patch(id, diff);
    }
  }
  return itemDiffByItemId;
}

/** 下書きdocへplanのpatchをローカル適用した複製を返す。 */
function applyDraftPatchLocally(
  draftDoc: Doc<"aiExpenseDrafts"> | null,
  draftPatch: Record<string, unknown>,
): Doc<"aiExpenseDrafts"> {
  return applyRecordPatch(
    draftDoc as unknown as Record<string, unknown>,
    draftPatch,
  ) as unknown as Doc<"aiExpenseDrafts">;
}

/** 明細doc群へ適用済み差分をローカル反映した複製を返す。 */
function applyItemDiffsLocally(
  items: Doc<"aiExpenseDraftItems">[],
  itemDiffByItemId: Map<string, Record<string, unknown>>,
): Doc<"aiExpenseDraftItems">[] {
  return items.map((item) => {
    const diff = itemDiffByItemId.get(item._id);
    return diff === undefined
      ? item
      : (applyRecordPatch(
          item as unknown as Record<string, unknown>,
          diff,
        ) as unknown as Doc<"aiExpenseDraftItems">);
  });
}
