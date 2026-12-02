import { hasReceiptTaxMetadata } from "../../../../lib/domain/receipt/tax/draftTaxMapping";
import { invalidateItemTaxRateConfirmation } from "../../../../lib/domain/receipt/tax/itemTaxConfirmation";
import { useState } from "react";
import {
  mapDraftItemsToReviewItems,
  mapDraftToReviewForm,
} from "../../../../lib/domain/aiExpenseDrafts/reviewDraftMapping";
import { emptyReviewForm } from "../utils/mappers";
import type {
  AiExpenseDraft,
  AiExpenseDraftItem,
  AiExpenseDraftWithItems,
  ReviewFormValues,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import {
  applyReceiptCategory,
  assignCategoryToItems,
  assignDiscountTarget,
  clearDiscountTargetsForItem,
  initializeReviewCategoryState,
  prepareReviewItemsForSubmit,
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

/** 選択した下書きからレビュー画面の初期状態を組み立てる。 */
function buildInitialReviewState({
  selectedReviewDraft,
  localReviewItems,
  selectedReviewDraftDetails,
}: {
  selectedReviewDraft: AiExpenseDraft;
  localReviewItems: AiExpenseDraftItem[] | undefined;
  selectedReviewDraftDetails: AiExpenseDraftWithItems | null | undefined;
}) {
  const mappedForm = mapDraftToReviewForm(selectedReviewDraft);
  const mappedItems = localReviewItems
    ? mapDraftItemsToReviewItems(localReviewItems)
    : selectedReviewDraftDetails
      ? mapDraftItemsToReviewItems(selectedReviewDraftDetails.items)
      : [];
  const categoryState = initializeReviewCategoryState(mappedItems, mappedForm.categoryId);
  return {
    form: { ...mappedForm, categoryId: categoryState.receiptCategoryId },
    items: applyReviewItemsTaxPreview(categoryState.items, {
      ...buildReviewTaxEvidence(selectedReviewDraft),
      paidTotalYen: Number(mappedForm.amountYen),
    }),
    isCategorySplit: categoryState.isCategorySplit,
  };
}

/** 金額入力の変更を明細の税計算用フィールドへ反映する。 */
function updateItemAmount(item: ReviewItemValues, value: string): ReviewItemValues {
  if (value.trim() === "") return { ...item, amountYen: value };
  const amountNum = Number(value);
  if (!Number.isFinite(amountNum)) return { ...item, amountYen: value };
  const warnings = reconcileNegativeLineWarnings(item.warnings, item.lineType, amountNum);
  if (item.taxResolutionStatus === "resolved" && item.amountBasis === "tax_included") {
    return {
      ...item,
      amountYen: value,
      printedAmountYen: amountNum,
      normalizedAmountYen: amountNum,
      warnings,
    };
  }
  return { ...item, amountYen: value, printedAmountYen: amountNum, warnings };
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
  if (field === "amountYen") return updateItemAmount(item, value);
  if (field === "lineType") {
    return {
      ...item,
      lineType: value as ReviewItemValues["lineType"],
      discountTargetItemId: undefined,
      warnings: reconcileNegativeLineWarnings(
        item.warnings,
        value as ReviewItemValues["lineType"],
        Number(item.amountYen),
      ),
    };
  }
  if (field !== "itemName") return { ...item, [field]: value };
  return updateItemName(item, value, receiptCategoryId);
}

/** 商品種別の変化に追従して割引参照と税確定状態を更新する。 */
function reconcileEditedDiscountAndTax(
  items: ReviewItemValues[],
  itemId: string,
  targetItem: ReviewItemValues | undefined,
) {
  let updated = items;
  const edited = updated.find((item) => item.id === itemId);
  if (
    targetItem &&
    edited &&
    !isDiscountLine(targetItem.itemName, targetItem.lineType) &&
    isDiscountLine(edited.itemName, edited.lineType)
  ) {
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

export function useReviewFormState({
  selectedReviewDraftId,
  selectedReviewDraft,
  localReviewItems,
  selectedReviewDraftDetails,
}: {
  selectedReviewDraftId: string | null;
  selectedReviewDraft: AiExpenseDraft | null;
  localReviewItems: AiExpenseDraftItem[] | undefined;
  selectedReviewDraftDetails: AiExpenseDraftWithItems | null | undefined;
}) {
  const [initializedReviewDraftId, setInitializedReviewDraftId] = useState<string | null>(null);
  const [reviewForm, setReviewForm] = useState<ReviewFormValues>(emptyReviewForm);
  const [reviewItems, setReviewItems] = useState<ReviewItemValues[]>([]);
  const [isCategorySplit, setIsCategorySplit] = useState(false);

  if (
    selectedReviewDraft &&
    selectedReviewDraft._id === selectedReviewDraftId &&
    initializedReviewDraftId !== selectedReviewDraft._id
  ) {
    const initialState = buildInitialReviewState({
      selectedReviewDraft,
      localReviewItems,
      selectedReviewDraftDetails,
    });
    setReviewForm(initialState.form);
    setReviewItems(initialState.items);
    setIsCategorySplit(initialState.isCategorySplit);
    setInitializedReviewDraftId(selectedReviewDraft._id);
  }

  const resetForm = () => {
    setInitializedReviewDraftId(null);
    setReviewForm(emptyReviewForm);
    setReviewItems([]);
    setIsCategorySplit(false);
  };

  const prepareForDraft = () => {
    setInitializedReviewDraftId(null);
    setReviewForm(emptyReviewForm);
    setReviewItems([]);
    setIsCategorySplit(false);
  };

  const recalculateReviewItems = (items: ReviewItemValues[]) =>
    applyReviewItemsTaxPreview(items, {
      ...buildReviewTaxEvidence(selectedReviewDraft),
      paidTotalYen: Number(reviewForm.amountYen),
    });

  const handleReviewFieldChange = (field: keyof ReviewFormValues, value: string) => {
    setReviewForm((current) => ({ ...current, [field]: value }));
    if (field === "amountYen") {
      setReviewItems((current) =>
        applyReviewItemsTaxPreview(current, {
          ...buildReviewTaxEvidence(selectedReviewDraft),
          paidTotalYen: Number(value),
        }),
      );
    }
    if (field === "categoryId") {
      setReviewItems((current) =>
        isCategorySplit
          ? prepareReviewItemsForSubmit(current, value)
          : applyReceiptCategory(current, value),
      );
    }
  };

  const handleReviewItemChange = (
    itemId: string,
    field: EditableReviewItemField,
    value: string,
  ) => {
    setReviewItems((current) => {
      const targetItem = current.find((item) => item.id === itemId);
      if (
        field === "categoryId" &&
        targetItem &&
        !isDiscountLine(targetItem.itemName, targetItem.lineType)
      ) {
        return assignCategoryToItems(current, [itemId], value);
      }
      let updated = current.map((item) =>
        item.id === itemId ? updateReviewItem(item, field, value, reviewForm.categoryId) : item,
      );

      if (field === "itemName" || field === "lineType") {
        updated = reconcileEditedDiscountAndTax(updated, itemId, targetItem);
      }

      const editedItem = updated.find((item) => item.id === itemId);
      if (editedItem?.amountYen.trim() === "") {
        return updated;
      }

      return recalculateReviewItems(updated);
    });
  };

  const handleAddReviewItem = () => {
    setReviewItems((current) => [
      ...current,
      {
        id: `new-${Date.now()}-${current.length}`,
        itemName: "",
        amountYen: "",
        categoryId: reviewForm.categoryId,
        usesReceiptCategory: true,
      },
    ]);
  };

  const handleRemoveReviewItem = (itemId: string) => {
    setReviewItems((current) => {
      const remaining = clearDiscountTargetsForItem(
        current.filter((item) => item.id !== itemId),
        itemId,
      );
      return recalculateReviewItems(remaining);
    });
  };

  const handleCategorySplitChange = (split: boolean) => {
    setIsCategorySplit(split);
    if (!split) {
      setReviewItems((current) => applyReceiptCategory(current, reviewForm.categoryId));
    }
  };

  const handleAssignCategoryToItems = (itemIds: string[], categoryId: string) => {
    setReviewItems((current) => assignCategoryToItems(current, itemIds, categoryId));
  };

  const handleDiscountTargetChange = (discountItemId: string, targetItemId: string) => {
    setReviewItems((current) =>
      recalculateReviewItems(assignDiscountTarget(current, discountItemId, targetItemId)),
    );
  };

  return {
    initializedReviewDraftId,
    setInitializedReviewDraftId,
    reviewForm,
    reviewItems,
    isCategorySplit,
    setReviewForm,
    setReviewItems,
    resetForm,
    prepareForDraft,
    handleReviewFieldChange,
    handleReviewItemChange,
    handleAddReviewItem,
    handleRemoveReviewItem,
    handleCategorySplitChange,
    handleAssignCategoryToItems,
    handleDiscountTargetChange,
  };
}
