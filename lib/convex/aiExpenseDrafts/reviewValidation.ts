import { isDiscountLine } from "../../domain/receipt/discountItems";
import type { DraftReviewItemInput } from "../../domain/aiExpenseDrafts/aiExpenseDraftItem";
import { applyRecordPatch, diffRecordPatch } from "../../domain/common/recordPatch";
import { ConvexError } from "convex/values";
import type { MutationCtx } from "../../../convex/_generated/server";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { type AiExpenseDraftDocumentType } from "../../../lib/domain/aiExpenseDrafts/constants";
import type { AiExpenseRegistrationMode } from "../../../lib/domain/aiExpenseDrafts/receiptDataContract";
import type { PriceTaxTreatment, TaxRateComposition } from "../../domain/receipt/tax/types";
import {
  getReviewCategoryErrorMessage,
  validateReviewCategory,
} from "../../../lib/domain/aiExpenseDrafts/reviewCategory";
import {
  buildReplacementDraftItemFields,
  getReviewItemReplaceErrorMessage,
  validateReviewItemCount,
  validateReviewItemIds,
} from "../../../lib/domain/aiExpenseDrafts/reviewItemReplace";
import { DRAFT_JUDGMENT_ITEM_LIMIT } from "../../../lib/domain/aiExpenseDrafts/judgmentItemWindow";
import { draftItemDocToFields, draftItemFieldsToDoc } from "./draftRecordMapping";
import {
  aggregateDraftItemsByCategory as aggregateDraftItemsByCategoryDomain,
  getDraftItemAggregationErrorMessage,
} from "../../../lib/domain/aiExpenseDrafts/reviewItems";

export { resolveReviewItemAmountsForReplace } from "../../../lib/domain/aiExpenseDrafts/reviewItemAmounts";
export {
  hasLowConfidenceItem,
  summarizeItems,
} from "../../../lib/domain/aiExpenseDrafts/reviewItems";

export type UpdateForReviewItem = Omit<DraftReviewItemInput, "itemId" | "categoryId"> & {
  itemId?: Id<"aiExpenseDraftItems">;
  categoryId: Id<"categories">;
};

export type UpdateForReviewArgs = {
  draftId: Id<"aiExpenseDrafts">;
  documentType: AiExpenseDraftDocumentType;
  shopName?: string;
  paymentPlace?: string;
  payeeName?: string;
  paymentPurpose?: string;
  date: string;
  amountYen: number;
  registrationMode?: AiExpenseRegistrationMode;
  priceTaxTreatment?: PriceTaxTreatment;
  taxRateComposition?: TaxRateComposition;
  categoryId: Id<"categories">;
  items?: UpdateForReviewItem[];
};

export async function assertActiveCategoryBelongsToGroup(
  ctx: Pick<MutationCtx, "db">,
  categoryId: Id<"categories">,
  groupId: Id<"groups">,
) {
  const category = await ctx.db.get(categoryId);
  const result = validateReviewCategory(category, groupId);
  if (!result.success) {
    throw new ConvexError(getReviewCategoryErrorMessage(result.error));
  }
}

export function aggregateDraftItemsByCategory(
  draft: Doc<"aiExpenseDrafts">,
  items: Doc<"aiExpenseDraftItems">[],
): Array<{ itemName: string; amountYen: number; categoryId: Id<"categories"> }> {
  const result = aggregateDraftItemsByCategoryDomain(
    {
      amountYen: draft.amountYen!,
      categoryId: draft.categoryId!,
      documentType: draft.documentType,
      shopName: draft.shopName,
      paymentPlace: draft.paymentPlace,
      payeeName: draft.payeeName,
      paymentPurpose: draft.paymentPurpose,
    },
    items,
  );
  if (!result.success) {
    throw new ConvexError(getDraftItemAggregationErrorMessage(result.error));
  }
  return result.items as Array<{
    itemName: string;
    amountYen: number;
    categoryId: Id<"categories">;
  }>;
}

type ExistingDraftItemsById = Map<Id<"aiExpenseDraftItems">, Doc<"aiExpenseDraftItems">>;

/** 置換入力と既存明細の件数・IDを検証して読み込む。 */
async function loadValidatedReplacementItems(
  ctx: Pick<MutationCtx, "db">,
  draftId: Id<"aiExpenseDrafts">,
  groupId: Id<"groups">,
  items: NonNullable<UpdateForReviewArgs["items"]>,
  existingDocs?: Doc<"aiExpenseDraftItems">[],
) {
  const countResult = validateReviewItemCount(items);
  if (!countResult.success) {
    throw new ConvexError(getReviewItemReplaceErrorMessage(countResult.error));
  }
  const existingItems =
    existingDocs ??
    (await ctx.db
      .query("aiExpenseDraftItems")
      .withIndex("by_group_id_and_draft_id", (q) => q.eq("groupId", groupId).eq("draftId", draftId))
      .order("asc")
      .take(DRAFT_JUDGMENT_ITEM_LIMIT + 1));
  if (existingItems.length > DRAFT_JUDGMENT_ITEM_LIMIT) {
    throw new ConvexError(getReviewItemReplaceErrorMessage("existing_items_exceed_window"));
  }
  const existingItemsById: ExistingDraftItemsById = new Map(
    existingItems.map((item) => [item._id, item]),
  );
  const idsResult = validateReviewItemIds(items, new Set<string>(existingItemsById.keys()));
  if (!idsResult.success) {
    throw new ConvexError(getReviewItemReplaceErrorMessage(idsResult.error));
  }
  return { existingItems, existingItemsById };
}

/** 入力明細または既存明細に保存された行種別を返す。 */
function submittedLineType(item: UpdateForReviewItem, existingItemsById: ExistingDraftItemsById) {
  return item.lineType ?? (item.itemId ? existingItemsById.get(item.itemId)?.lineType : undefined);
}

type DiscountTarget = NonNullable<UpdateForReviewItem["discountTarget"]>;

/** 明示指定がない割引対象を既存明細の保存値から復元する。 */
function resolveRequestedDiscountTarget(
  item: UpdateForReviewItem,
  previous: Doc<"aiExpenseDraftItems"> | undefined,
) {
  return item.discountTarget === undefined
    ? previous?.discountTargetItemId
      ? { itemId: previous.discountTargetItemId }
      : null
    : item.discountTarget;
}

/** itemIdまたは入力index指定を、置換入力内のindexへ変換する。 */
function resolveDiscountTargetIndex(
  target: DiscountTarget,
  items: NonNullable<UpdateForReviewArgs["items"]>,
) {
  return "itemId" in target
    ? items.findIndex((candidate) => candidate.itemId === target.itemId)
    : target.itemIndex;
}

/** 明細が割引行として扱われるか判定する。 */
function isSubmittedDiscountLine(
  item: UpdateForReviewItem,
  previous: Doc<"aiExpenseDraftItems"> | undefined,
) {
  return isDiscountLine(item.itemName, item.lineType ?? previous?.lineType);
}

/** 割引対象に選ばれた明細自体が割引行か判定する。 */
function isDiscountTargetLine(
  items: NonNullable<UpdateForReviewArgs["items"]>,
  targetIndex: number,
  existingItemsById: ExistingDraftItemsById,
) {
  return isDiscountLine(
    items[targetIndex].itemName,
    submittedLineType(items[targetIndex], existingItemsById),
  );
}

/** 明示指定のない保存済み割引対象を、無効なら引き継がないか判定する。 */
function shouldDropInheritedDiscountTarget({
  existingItemsById,
  item,
  items,
  previous,
  targetIndex,
}: {
  existingItemsById: ExistingDraftItemsById;
  item: UpdateForReviewItem;
  items: NonNullable<UpdateForReviewArgs["items"]>;
  previous: Doc<"aiExpenseDraftItems"> | undefined;
  targetIndex: number;
}) {
  return (
    item.discountTarget === undefined &&
    (targetIndex === -1 ||
      !isSubmittedDiscountLine(item, previous) ||
      isDiscountTargetLine(items, targetIndex, existingItemsById))
  );
}

/** 明示された割引対象indexが有効な非割引行を指すことを検証する。 */
function assertValidDiscountTarget({
  existingItemsById,
  item,
  items,
  previous,
  targetIndex,
}: {
  existingItemsById: ExistingDraftItemsById;
  item: UpdateForReviewItem;
  items: NonNullable<UpdateForReviewArgs["items"]>;
  previous: Doc<"aiExpenseDraftItems"> | undefined;
  targetIndex: number;
}) {
  if (
    !Number.isInteger(targetIndex) ||
    targetIndex < 0 ||
    targetIndex >= items.length ||
    !isSubmittedDiscountLine(item, previous) ||
    isDiscountTargetLine(items, targetIndex, existingItemsById)
  ) {
    throw new ConvexError("Invalid discount target");
  }
}

/** 各割引行が参照する対象明細の入力indexを解決する。 */
function resolveDiscountTargetIndexes(
  items: NonNullable<UpdateForReviewArgs["items"]>,
  existingItemsById: ExistingDraftItemsById,
) {
  return items.map((item) => {
    const previous = item.itemId === undefined ? undefined : existingItemsById.get(item.itemId);
    const target = resolveRequestedDiscountTarget(item, previous);
    if (target === null) return undefined;
    const targetIndex = resolveDiscountTargetIndex(target, items);
    if (
      shouldDropInheritedDiscountTarget({ existingItemsById, item, items, previous, targetIndex })
    ) {
      return undefined;
    }
    assertValidDiscountTarget({ existingItemsById, item, items, previous, targetIndex });
    return targetIndex;
  });
}

/** 入力に残らなかった既存明細を削除する。 */
async function deleteRemovedDraftItems(
  ctx: Pick<MutationCtx, "db">,
  existingItems: Doc<"aiExpenseDraftItems">[],
  submittedItemIds: Set<Id<"aiExpenseDraftItems">>,
) {
  for (const existing of existingItems) {
    if (!submittedItemIds.has(existing._id)) {
      await ctx.db.delete(existing._id);
    }
  }
}

type SubmittedDraftItem = NonNullable<UpdateForReviewArgs["items"]>[number];
type DraftItemTargetFields = Omit<Doc<"aiExpenseDraftItems">, "_id" | "_creationTime">;

/** 入力明細を検証し、書き込み対象の既存行と永続化fieldを解決する。 */
async function resolveSubmittedDraftItemTarget({
  ctx,
  draftId,
  groupId,
  item,
  existingItemsById,
  now,
}: {
  ctx: Pick<MutationCtx, "db">;
  draftId: Id<"aiExpenseDrafts">;
  groupId: Id<"groups">;
  item: SubmittedDraftItem;
  existingItemsById: ExistingDraftItemsById;
  now: number;
}) {
  const previous = item.itemId === undefined ? undefined : existingItemsById.get(item.itemId);
  const built = buildReplacementDraftItemFields({
    groupId,
    draftId,
    item,
    previous: previous === undefined ? undefined : draftItemDocToFields(previous),
    now,
  });
  if (!built.success) {
    throw new ConvexError(getReviewItemReplaceErrorMessage(built.error));
  }
  await assertActiveCategoryBelongsToGroup(ctx, item.categoryId, groupId);
  const {
    _id: _ignoredId,
    _creationTime: _ignoredCreationTime,
    ...targetFields
  } = draftItemFieldsToDoc(built.fields);
  return { previous, targetFields };
}

/** 新規明細をinsertし、メモリ上のDocとして返す。 */
async function insertSubmittedDraftItem(
  ctx: Pick<MutationCtx, "db">,
  targetFields: DraftItemTargetFields,
  now: number,
) {
  const newId = await ctx.db.insert("aiExpenseDraftItems", targetFields);
  return { _id: newId, _creationTime: now, ...targetFields };
}

/** 既存明細に対して、削除された任意fieldも含む完全なpatchを作る。 */
function buildExistingDraftItemPatch(
  previous: Doc<"aiExpenseDraftItems">,
  targetFields: DraftItemTargetFields,
) {
  // previous にあって built.fields に無いキーはフィールド削除として扱う。
  const patch: Record<string, unknown> = { ...targetFields };
  for (const key of Object.keys(previous)) {
    if (key !== "_id" && key !== "_creationTime" && !(key in targetFields)) {
      patch[key] = undefined;
    }
  }
  return patch;
}

/** 既存明細を内容差があるときだけpatchし、最新Docを返す。 */
async function upsertExistingSubmittedDraftItem({
  ctx,
  previous,
  targetFields,
}: {
  ctx: Pick<MutationCtx, "db">;
  previous: Doc<"aiExpenseDraftItems">;
  targetFields: DraftItemTargetFields;
}) {
  const patch = buildExistingDraftItemPatch(previous, targetFields);
  const diff = diffRecordPatch(previous as unknown as Record<string, unknown>, patch, [
    "createdAt",
    "updatedAt",
  ]);
  if (diff === null) {
    return previous;
  }
  await ctx.db.patch(previous._id, diff);
  return applyRecordPatch(
    previous as unknown as Record<string, unknown>,
    patch,
  ) as unknown as Doc<"aiExpenseDraftItems">;
}

/** 入力明細を既存IDに応じてinsertまたはpatchする。 */
async function upsertSubmittedDraftItems({
  ctx,
  draftId,
  groupId,
  items,
  existingItemsById,
  now,
}: {
  ctx: Pick<MutationCtx, "db">;
  draftId: Id<"aiExpenseDrafts">;
  groupId: Id<"groups">;
  items: NonNullable<UpdateForReviewArgs["items"]>;
  existingItemsById: ExistingDraftItemsById;
  now: number;
}) {
  const keptById = new Map<Id<"aiExpenseDraftItems">, Doc<"aiExpenseDraftItems">>();
  const insertedDocs: Doc<"aiExpenseDraftItems">[] = [];
  const submittedDocs: Doc<"aiExpenseDraftItems">[] = [];
  for (const item of items) {
    const { previous, targetFields } = await resolveSubmittedDraftItemTarget({
      ctx,
      draftId,
      groupId,
      item,
      existingItemsById,
      now,
    });
    if (previous === undefined) {
      const doc = await insertSubmittedDraftItem(ctx, targetFields, now);
      insertedDocs.push(doc);
      submittedDocs.push(doc);
      continue;
    }
    const doc = await upsertExistingSubmittedDraftItem({ ctx, previous, targetFields });
    keptById.set(previous._id, doc);
    submittedDocs.push(doc);
  }
  return { keptById, insertedDocs, submittedDocs };
}

/** 明細ID確定後に割引対象リンクを同期する。 */
async function syncDiscountTargetLinks(
  ctx: Pick<MutationCtx, "db">,
  submittedDocs: Doc<"aiExpenseDraftItems">[],
  targetIndexes: Array<number | undefined>,
) {
  for (const [index, doc] of submittedDocs.entries()) {
    const targetIndex = targetIndexes[index];
    const targetId = targetIndex === undefined ? undefined : submittedDocs[targetIndex]._id;
    if (doc.discountTargetItemId !== targetId) {
      await ctx.db.patch(doc._id, { discountTargetItemId: targetId });
      if (targetId === undefined) delete doc.discountTargetItemId;
      else doc.discountTargetItemId = targetId;
    }
  }
}

/** 既存順を保った置換後の明細一覧を組み立てる。 */
function buildReplacementResult({
  existingItems,
  submittedItemIds,
  keptById,
  insertedDocs,
}: {
  existingItems: Doc<"aiExpenseDraftItems">[];
  submittedItemIds: Set<Id<"aiExpenseDraftItems">>;
  keptById: Map<Id<"aiExpenseDraftItems">, Doc<"aiExpenseDraftItems">>;
  insertedDocs: Doc<"aiExpenseDraftItems">[];
}) {
  return [
    ...existingItems
      .filter((item) => submittedItemIds.has(item._id))
      .map((item) => keptById.get(item._id) ?? item),
    ...insertedDocs,
  ];
}

/**
 * レビュー入力で明細を差分更新する。
 * 変わった明細だけ patch・増えた明細は insert・消えた明細は delete し、
 * 置き換え後の明細一覧（ストレージ順）を返す。
 * existingDocs に既読の明細を渡せば DB 再取得を省略する。
 */
export async function replaceDraftItemsForReview(
  ctx: Pick<MutationCtx, "db">,
  draftId: Id<"aiExpenseDrafts">,
  groupId: Id<"groups">,
  items: NonNullable<UpdateForReviewArgs["items"]>,
  now: number,
  existingDocs?: Doc<"aiExpenseDraftItems">[],
): Promise<Doc<"aiExpenseDraftItems">[]> {
  const { existingItems, existingItemsById } = await loadValidatedReplacementItems(
    ctx,
    draftId,
    groupId,
    items,
    existingDocs,
  );
  const targetIndexes = resolveDiscountTargetIndexes(items, existingItemsById);
  const submittedItemIds = new Set(
    items
      .map((item) => item.itemId)
      .filter((id): id is Id<"aiExpenseDraftItems"> => id !== undefined),
  );
  await deleteRemovedDraftItems(ctx, existingItems, submittedItemIds);
  const { keptById, insertedDocs, submittedDocs } = await upsertSubmittedDraftItems({
    ctx,
    draftId,
    groupId,
    items,
    existingItemsById,
    now,
  });
  await syncDiscountTargetLinks(ctx, submittedDocs, targetIndexes);
  return buildReplacementResult({ existingItems, submittedItemIds, keptById, insertedDocs });
}
