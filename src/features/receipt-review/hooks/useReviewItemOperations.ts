import { hasReceiptTaxMetadata } from "../../../../lib/domain/receipt/tax/draftTaxMapping";
import { invalidateItemTaxRateConfirmation } from "../../../../lib/domain/receipt/tax/itemTaxConfirmation";
import type { Dispatch, SetStateAction } from "react";
import type {
  AiExpenseDraft,
  ReviewFormValues,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import {
  assignCategoryToItems,
  assignDiscountTarget,
  clearDiscountTargetsForItem,
} from "../../../../lib/domain/aiExpenseDrafts/reviewItemCategories";
import { isDiscountItemName, isDiscountLine } from "../../../../lib/domain/receipt/discountItems";
import {
  applyReviewItemsTaxPreview,
  buildReviewTaxEvidence,
} from "../../../../lib/domain/aiExpenseDrafts/reviewItemsTaxPreview";
import { reconcileNegativeLineWarnings } from "../utils/negativeLineWarnings";

type EditableReviewItemField = keyof Pick<
  ReviewItemValues,
  "itemName" | "amountYen" | "categoryId" | "lineType"
>;

function hasNegativeAmountLineTypeRecord(item: ReviewItemValues) {
  return item.lineTypeBeforeNegativeAmount !== undefined;
}

function canAutoSwitchToDiscount(item: ReviewItemValues) {
  if (item.lineType === undefined) return !isDiscountItemName(item.itemName);
  return item.lineType === "item";
}

function resolveRestoredNegativeAmountCategory(item: ReviewItemValues, receiptCategoryId: string) {
  const recordedCategoryId = item.categoryIdBeforeNegativeAmount;
  const recordedUsesReceiptCategory = item.usesReceiptCategoryBeforeNegativeAmount;
  if (recordedCategoryId === undefined) {
    return { categoryId: receiptCategoryId, usesReceiptCategory: true };
  }
  if (recordedCategoryId === "") {
    return { categoryId: "", usesReceiptCategory: recordedUsesReceiptCategory };
  }
  if (recordedUsesReceiptCategory === true) {
    return { categoryId: receiptCategoryId, usesReceiptCategory: true };
  }
  return {
    categoryId: recordedCategoryId,
    usesReceiptCategory: recordedUsesReceiptCategory,
  };
}

function reconcileNegativeAmountLineType(
  item: ReviewItemValues,
  amountNum: number,
  receiptCategoryId: string,
): ReviewItemValues {
  if (Number.isInteger(amountNum) && amountNum < 0 && canAutoSwitchToDiscount(item)) {
    return {
      ...item,
      lineType: "discount",
      lineTypeBeforeNegativeAmount: item.lineType ?? null,
      categoryIdBeforeNegativeAmount: item.categoryId,
      usesReceiptCategoryBeforeNegativeAmount: item.usesReceiptCategory,
      categoryId: "",
      usesReceiptCategory: false,
      discountTargetItemId: undefined,
      warnings: reconcileNegativeLineWarnings(item.warnings, "discount", amountNum),
    };
  }
  if (amountNum >= 0 && hasNegativeAmountLineTypeRecord(item)) {
    const rest = { ...item };
    const recordedLineType = rest.lineTypeBeforeNegativeAmount;
    const restoredCategory = resolveRestoredNegativeAmountCategory(item, receiptCategoryId);
    delete rest.lineTypeBeforeNegativeAmount;
    delete rest.categoryIdBeforeNegativeAmount;
    delete rest.usesReceiptCategoryBeforeNegativeAmount;
    const originalLineType = recordedLineType === null ? undefined : recordedLineType;
    return {
      ...rest,
      lineType: originalLineType,
      categoryId: restoredCategory.categoryId,
      usesReceiptCategory: restoredCategory.usesReceiptCategory,
      discountTargetItemId: undefined,
      warnings: reconcileNegativeLineWarnings(item.warnings, originalLineType, amountNum),
    };
  }
  return item;
}

/** 金額入力の変更を明細の税計算用フィールドへ反映する。 */
function updateItemAmount(
  item: ReviewItemValues,
  value: string,
  receiptCategoryId: string,
): ReviewItemValues {
  if (value.trim() === "") return { ...item, amountYen: value };
  const amountNum = Number(value);
  if (!Number.isFinite(amountNum)) return { ...item, amountYen: value };
  const warnings = reconcileNegativeLineWarnings(item.warnings, item.lineType, amountNum);
  const updated =
    item.taxResolutionStatus === "resolved" && item.amountBasis === "tax_included"
      ? {
          ...item,
          amountYen: value,
          printedAmountYen: amountNum,
          normalizedAmountYen: amountNum,
          warnings,
        }
      : { ...item, amountYen: value, printedAmountYen: amountNum, warnings };
  return reconcileNegativeAmountLineType(updated, amountNum, receiptCategoryId);
}

/** 商品名変更に伴う割引明細のカテゴリ状態を調整する。 */
function updateItemName(
  item: ReviewItemValues,
  value: string,
  receiptCategoryId: string,
): ReviewItemValues {
  const wasDiscount = isDiscountItemName(item.itemName);
  const isDiscount = isDiscountItemName(value);
  if (!wasDiscount && isDiscount) {
    return {
      ...item,
      itemName: value,
      categoryId: "",
      usesReceiptCategory: false,
      discountTargetItemId: undefined,
    };
  }
  if (wasDiscount && !isDiscount) {
    return {
      ...item,
      itemName: value,
      categoryId: receiptCategoryId,
      usesReceiptCategory: true,
      discountTargetItemId: undefined,
    };
  }
  return { ...item, itemName: value };
}

/** 明細1件へ編集値を反映する。 */
function updateReviewItem(
  item: ReviewItemValues,
  field: EditableReviewItemField,
  value: string,
  receiptCategoryId: string,
): ReviewItemValues {
  if (field === "categoryId") {
    return { ...item, categoryId: value, discountTargetItemId: undefined };
  }
  if (field === "amountYen") return updateItemAmount(item, value, receiptCategoryId);
  if (field === "lineType") {
    const updated: ReviewItemValues = {
      ...item,
      lineType: value as ReviewItemValues["lineType"],
      discountTargetItemId: undefined,
      warnings: reconcileNegativeLineWarnings(
        item.warnings,
        value as ReviewItemValues["lineType"],
        Number(item.amountYen),
      ),
    };
    delete updated.lineTypeBeforeNegativeAmount;
    delete updated.categoryIdBeforeNegativeAmount;
    delete updated.usesReceiptCategoryBeforeNegativeAmount;
    delete updated.discountTargetLinksBeforeNegativeAmount;
    return updated;
  }
  if (field !== "itemName") return { ...item, [field]: value };
  return updateItemName(item, value, receiptCategoryId);
}

function collectDiscountTargetLinksForItem(items: ReviewItemValues[], itemId: string) {
  return items.flatMap((item) =>
    item.discountTargetItemId === itemId
      ? [{ discountItemId: item.id, categoryId: item.categoryId }]
      : [],
  );
}

function recordClearedDiscountTargetLinks(items: ReviewItemValues[], itemId: string) {
  const links = collectDiscountTargetLinksForItem(items, itemId);
  if (links.length === 0) return items;
  return items.map((item) =>
    item.id === itemId ? { ...item, discountTargetLinksBeforeNegativeAmount: links } : item,
  );
}

/** 商品種別の変化に追従して割引参照と税確定状態を更新する。 */
function reconcileEditedDiscountAndTax(
  items: ReviewItemValues[],
  itemId: string,
  targetItem: ReviewItemValues | undefined,
  recordClearedDiscountLinks: boolean,
) {
  let updated = items;
  const edited = updated.find((item) => item.id === itemId);
  if (
    targetItem &&
    edited &&
    !isDiscountLine(targetItem.itemName, targetItem.lineType) &&
    isDiscountLine(edited.itemName, edited.lineType)
  ) {
    if (recordClearedDiscountLinks) {
      updated = recordClearedDiscountTargetLinks(updated, itemId);
    }
    updated = clearDiscountTargetsForItem(updated, itemId);
  }
  return updated.map((item) => {
    if (item.id !== itemId || !targetItem || !hasReceiptTaxMetadata({}, [item])) return item;
    const changed =
      item.itemName.trim() !== targetItem.itemName.trim() ||
      (item.lineType ?? "item") !== (targetItem.lineType ?? "item");
    return changed
      ? { ...invalidateItemTaxRateConfirmation(item), confirmedTaxRatePercent: undefined }
      : item;
  });
}

function removeDiscountTargetLinkRecord(items: ReviewItemValues[], discountItemId: string) {
  return items.map((item) => {
    const links = item.discountTargetLinksBeforeNegativeAmount;
    if (!links?.some((link) => link.discountItemId === discountItemId)) return item;
    const remainingLinks = links.filter((link) => link.discountItemId !== discountItemId);
    const updated = { ...item };
    if (remainingLinks.length === 0) {
      delete updated.discountTargetLinksBeforeNegativeAmount;
    } else {
      updated.discountTargetLinksBeforeNegativeAmount = remainingLinks;
    }
    return updated;
  });
}

function restoreNegativeAmountDiscountTargetLinks(items: ReviewItemValues[], itemId: string) {
  const edited = items.find((item) => item.id === itemId);
  const links = edited?.discountTargetLinksBeforeNegativeAmount;
  if (!edited || links === undefined) return items;
  if (edited.lineTypeBeforeNegativeAmount !== undefined || Number(edited.amountYen) < 0) {
    return items;
  }
  const canRestoreLinks = !isDiscountLine(edited.itemName, edited.lineType);
  return items.map((item) => {
    if (item.id === itemId) {
      const rest = { ...item };
      delete rest.discountTargetLinksBeforeNegativeAmount;
      return rest;
    }
    const link = links.find((candidate) => candidate.discountItemId === item.id);
    if (
      !link ||
      !canRestoreLinks ||
      !isDiscountLine(item.itemName, item.lineType) ||
      item.discountTargetItemId !== undefined ||
      item.categoryId !== ""
    ) {
      return item;
    }
    return { ...item, categoryId: link.categoryId, discountTargetItemId: itemId };
  });
}

/** 編集反映後の明細一覧を計算する。 */
function computeEditedReviewItems({
  current,
  itemId,
  field,
  value,
  receiptCategoryId,
  recalculateItems,
}: {
  current: ReviewItemValues[];
  itemId: string;
  field: EditableReviewItemField;
  value: string;
  receiptCategoryId: string;
  recalculateItems: (items: ReviewItemValues[]) => ReviewItemValues[];
}) {
  const targetItem = current.find((item) => item.id === itemId);
  if (
    field === "categoryId" &&
    targetItem &&
    !isDiscountLine(targetItem.itemName, targetItem.lineType)
  ) {
    return assignCategoryToItems(current, [itemId], value);
  }
  let updated = current.map((item) =>
    item.id === itemId ? updateReviewItem(item, field, value, receiptCategoryId) : item,
  );

  if (field === "itemName" || field === "lineType" || field === "amountYen") {
    updated = reconcileEditedDiscountAndTax(updated, itemId, targetItem, field === "amountYen");
    if (field === "amountYen") {
      updated = restoreNegativeAmountDiscountTargetLinks(updated, itemId);
    }
  }

  const editedItem = updated.find((item) => item.id === itemId);
  if (editedItem?.amountYen.trim() === "") {
    return updated;
  }

  return recalculateItems(updated);
}

/** 追加用の空明細を組み立てる。 */
function buildNewReviewItem(categoryId: string, currentLength: number) {
  return {
    id: `new-${Date.now()}-${currentLength}`,
    itemName: "",
    amountYen: "",
    categoryId,
    usesReceiptCategory: true,
  };
}

type ReviewItemHandlerDeps = {
  setReviewItems: Dispatch<SetStateAction<ReviewItemValues[]>>;
  recalculateItems: (items: ReviewItemValues[]) => ReviewItemValues[];
};

/** 明細の編集・追加・削除ハンドラをsetReviewItemsへ接続して作る。 */
function createItemEditHandlers({
  receiptCategoryId,
  setReviewItems,
  recalculateItems,
}: ReviewItemHandlerDeps & { receiptCategoryId: string }) {
  const handleReviewItemChange = (
    itemId: string,
    field: EditableReviewItemField,
    value: string,
  ) => {
    setReviewItems((current) =>
      computeEditedReviewItems({
        current,
        itemId,
        field,
        value,
        receiptCategoryId,
        recalculateItems,
      }),
    );
  };

  const handleAddReviewItem = () => {
    setReviewItems((current) => [
      ...current,
      buildNewReviewItem(receiptCategoryId, current.length),
    ]);
  };

  const handleRemoveReviewItem = (itemId: string) => {
    setReviewItems((current) => {
      const remaining = clearDiscountTargetsForItem(
        current.filter((item) => item.id !== itemId),
        itemId,
      );
      return recalculateItems(remaining);
    });
  };

  return { handleReviewItemChange, handleAddReviewItem, handleRemoveReviewItem };
}

/** カテゴリ割当と割引参照の変更ハンドラを作る。 */
function createItemAssignmentHandlers({ setReviewItems, recalculateItems }: ReviewItemHandlerDeps) {
  const handleAssignCategoryToItems = (itemIds: string[], categoryId: string) => {
    setReviewItems((current) => assignCategoryToItems(current, itemIds, categoryId));
  };

  const handleDiscountTargetChange = (discountItemId: string, targetItemId: string) => {
    setReviewItems((current) =>
      recalculateItems(
        assignDiscountTarget(
          removeDiscountTargetLinkRecord(current, discountItemId),
          discountItemId,
          targetItemId,
        ),
      ),
    );
  };

  return { handleAssignCategoryToItems, handleDiscountTargetChange };
}

/** レビュー明細の編集・追加・削除・割引参照操作を管理する。 */
export function useReviewItemOperations({
  selectedReviewDraft,
  reviewForm,
  setReviewItems,
}: {
  selectedReviewDraft: AiExpenseDraft | null;
  reviewForm: ReviewFormValues;
  setReviewItems: Dispatch<SetStateAction<ReviewItemValues[]>>;
}) {
  const recalculateReviewItems = (items: ReviewItemValues[]) =>
    applyReviewItemsTaxPreview(items, {
      ...buildReviewTaxEvidence(selectedReviewDraft),
      paidTotalYen: Number(reviewForm.amountYen),
    });

  return {
    recalculateReviewItems,
    ...createItemEditHandlers({
      receiptCategoryId: reviewForm.categoryId,
      setReviewItems,
      recalculateItems: recalculateReviewItems,
    }),
    ...createItemAssignmentHandlers({ setReviewItems, recalculateItems: recalculateReviewItems }),
  };
}
