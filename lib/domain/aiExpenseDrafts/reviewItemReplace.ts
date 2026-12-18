import {
  confirmItemAmountBasis,
  confirmItemTaxRate,
  invalidateItemTaxRateConfirmation,
} from "../receipt/tax/itemTaxConfirmation";
import { hasReceiptTaxMetadata, type DraftItemTaxFields } from "../receipt/tax/draftTaxMapping";
/**
 * レビュー入力で下書き明細を置き換える際の純粋ルール。
 * 上限・itemId 検証・置換明細フィールドの構築を担い、永続化は infra に委ねる。
 */
import { isValidSignedLineItemAmount } from "../receipt/discountItems";
import { trimOptional } from "../common/string";
import type { AiExpenseDraftItemFields, DraftReviewItemInput } from "./aiExpenseDraftItem";
import { DRAFT_JUDGMENT_ITEM_LIMIT } from "./judgmentItemWindow";
import { resolveReviewItemAmountsForReplace } from "./reviewItemAmounts";

type ReviewItemReplaceError =
  | "existing_items_exceed_window"
  | "too_many_items"
  | "duplicate_item_id"
  | "item_not_in_draft"
  | "name_or_amount_required";

const reviewItemReplaceErrorMessages: Record<ReviewItemReplaceError, string> = {
  existing_items_exceed_window: `Draft contains more than ${DRAFT_JUDGMENT_ITEM_LIMIT} items`,
  too_many_items: `Draft items must be ${DRAFT_JUDGMENT_ITEM_LIMIT} or fewer`,
  duplicate_item_id: "Draft item ID must not be duplicated",
  item_not_in_draft: "Draft item does not belong to the current draft",
  name_or_amount_required: "Draft item name and amount are required",
};

export function getReviewItemReplaceErrorMessage(error: ReviewItemReplaceError): string {
  return reviewItemReplaceErrorMessages[error];
}

/** 送信明細数の上限を検証する。既存明細の取得前に行う。上限は判定窓と同じ。 */
export function validateReviewItemCount(
  items: readonly unknown[],
): { success: true } | { success: false; error: "too_many_items" } {
  if (items.length > DRAFT_JUDGMENT_ITEM_LIMIT) {
    return { success: false, error: "too_many_items" };
  }
  return { success: true };
}

/** 送信された itemId が重複せず、すべて現在の下書きの明細を指すことを検証する。 */
export function validateReviewItemIds(
  items: readonly { itemId?: string }[],
  existingItemIds: ReadonlySet<string>,
): { success: true } | { success: false; error: "duplicate_item_id" | "item_not_in_draft" } {
  const submitted = new Set<string>();
  for (const item of items) {
    if (item.itemId === undefined) {
      continue;
    }
    if (submitted.has(item.itemId)) {
      return { success: false, error: "duplicate_item_id" };
    }
    if (!existingItemIds.has(item.itemId)) {
      return { success: false, error: "item_not_in_draft" };
    }
    submitted.add(item.itemId);
  }
  return { success: true };
}

type ReplacementValidationInput = {
  itemName: string | undefined;
  amountYen: number;
  lineType: DraftReviewItemInput["lineType"] | undefined;
};

/** 置換明細に必須の名前と符号条件を満たす金額があるか検証する。 */
function validateReplacementItemBasics({
  itemName,
  amountYen,
  lineType,
}: ReplacementValidationInput): boolean {
  return itemName !== undefined && isValidSignedLineItemAmount(itemName, amountYen, lineType);
}

/** 商品名または行種別が変わり、税率確認を無効化すべきか判定する。 */
function replacementIdentityChanged(
  itemName: string,
  lineType: AiExpenseDraftItemFields["lineType"] | undefined,
  previous: AiExpenseDraftItemFields | undefined,
): boolean {
  return (
    previous !== undefined &&
    (itemName !== previous.itemName.trim() ||
      (lineType ?? "item") !== (previous.lineType ?? "item"))
  );
}

/** 既存明細の税状態を引き継ぎ、identity変更とユーザー確認を反映する。 */
function resolveReplacementTaxItem(
  previous: AiExpenseDraftItemFields | undefined,
  item: DraftReviewItemInput,
  itemName: string,
  lineType: AiExpenseDraftItemFields["lineType"] | undefined,
): DraftItemTaxFields | undefined {
  let taxItem: DraftItemTaxFields | undefined = previous;
  if (
    taxItem &&
    replacementIdentityChanged(itemName, lineType, previous) &&
    hasReceiptTaxMetadata({}, [taxItem])
  ) {
    taxItem = invalidateItemTaxRateConfirmation(taxItem);
  }
  if (item.confirmedTaxRatePercent !== undefined || item.confirmedAmountBasis !== undefined) {
    taxItem ??= { itemName, lineType };
  }
  if (taxItem && item.confirmedTaxRatePercent !== undefined) {
    taxItem = confirmItemTaxRate(taxItem, item.confirmedTaxRatePercent);
  }
  if (taxItem && item.confirmedAmountBasis !== undefined) {
    taxItem = confirmItemAmountBasis(taxItem, item.confirmedAmountBasis);
  }
  return taxItem;
}

/** 新旧形式の税率マーカーを保存形式へ正規化する。 */
function resolveReplacementMarkers(
  taxItem: DraftItemTaxFields | undefined,
): AiExpenseDraftItemFields["markers"] {
  if (taxItem?.markers?.length) return taxItem.markers;
  if (taxItem?.taxMarker) return [taxItem.taxMarker];
  return taxItem?.markers;
}

/** 金額解決結果に正規化額が無ければ既存値を保持する。 */
function resolveReplacementNormalizedAmount(
  amounts: ReturnType<typeof resolveReviewItemAmountsForReplace>,
  previous: AiExpenseDraftItemFields | undefined,
): number | undefined {
  return "normalizedAmountYen" in amounts
    ? amounts.normalizedAmountYen
    : previous?.normalizedAmountYen;
}

/** 置換入力・既存明細・税状態から保存用フィールドを組み立てる。 */
function assembleReplacementDraftItemFields(args: {
  groupId: string;
  draftId: string;
  item: DraftReviewItemInput;
  itemName: string;
  lineType: AiExpenseDraftItemFields["lineType"] | undefined;
  previous: AiExpenseDraftItemFields | undefined;
  taxItem: DraftItemTaxFields | undefined;
  amounts: ReturnType<typeof resolveReviewItemAmountsForReplace>;
  now: number;
}): AiExpenseDraftItemFields {
  const { groupId, draftId, item, itemName, lineType, previous, taxItem, amounts, now } = args;
  return {
    groupId,
    draftId,
    itemName,
    lineType,
    discountTargetItemId: previous?.discountTargetItemId,
    amountYen: amounts.amountYen,
    printedAmountYen: amounts.printedAmountYen,
    categoryId: item.categoryId,
    amountBasis: taxItem?.amountBasis,
    taxRatePercent: taxItem?.taxRatePercent,
    markers: resolveReplacementMarkers(taxItem),
    allocatedTaxYen: taxItem?.allocatedTaxYen,
    taxAllocationStatus:
      previous && hasReceiptTaxMetadata({}, [previous]) ? "unallocated" : undefined,
    normalizedAmountYen: resolveReplacementNormalizedAmount(amounts, previous),
    taxResolutionStatus: taxItem?.taxResolutionStatus,
    taxResolutionSource: taxItem?.taxResolutionSource,
    taxReviewReasons: taxItem?.taxReviewReasons,
    taxConfirmedFields: taxItem?.taxConfirmedFields,
    quantity: previous?.quantity,
    unitPriceYen: previous?.unitPriceYen,
    categoryName: previous?.categoryName,
    confidence: item.confidence ?? {
      itemName: 1,
      amountYen: 1,
      categoryId: 1,
    },
    warnings: item.warnings ?? previous?.warnings,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 置換後の明細フィールドを構築する。
 * previous があれば税関連フィールドを継承し、金額は resolveReviewItemAmountsForReplace で解決する。
 */
export function buildReplacementDraftItemFields(args: {
  groupId: string;
  draftId: string;
  item: DraftReviewItemInput;
  previous: AiExpenseDraftItemFields | undefined;
  now: number;
}):
  | { success: true; fields: AiExpenseDraftItemFields }
  | { success: false; error: "name_or_amount_required" } {
  const { groupId, draftId, item, previous, now } = args;
  const itemName = trimOptional(item.itemName);
  const lineType = item.lineType ?? previous?.lineType;
  if (
    !itemName ||
    !validateReplacementItemBasics({ itemName, amountYen: item.amountYen, lineType })
  ) {
    return { success: false, error: "name_or_amount_required" };
  }
  const taxItem = resolveReplacementTaxItem(previous, item, itemName, lineType);
  const amounts = resolveReviewItemAmountsForReplace(item.amountYen, previous);
  return {
    success: true,
    fields: assembleReplacementDraftItemFields({
      groupId,
      draftId,
      item,
      itemName,
      lineType,
      previous,
      taxItem,
      amounts,
      now,
    }),
  };
}
