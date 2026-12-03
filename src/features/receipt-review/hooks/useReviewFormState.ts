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
  initializeReviewCategoryState,
  prepareReviewItemsForSubmit,
} from "../../../../lib/domain/aiExpenseDrafts/reviewItemCategories";
import {
  applyReviewItemsTaxPreview,
  buildReviewTaxEvidence,
} from "../../../../lib/domain/aiExpenseDrafts/reviewItemsTaxPreview";
import { useReviewItemOperations } from "./useReviewItemOperations";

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
  const {
    handleReviewItemChange,
    handleAddReviewItem,
    handleRemoveReviewItem,
    handleAssignCategoryToItems,
    handleDiscountTargetChange,
  } = useReviewItemOperations({ selectedReviewDraft, reviewForm, setReviewItems });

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

  const handleCategorySplitChange = (split: boolean) => {
    setIsCategorySplit(split);
    if (!split) {
      setReviewItems((current) => applyReceiptCategory(current, reviewForm.categoryId));
    }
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
