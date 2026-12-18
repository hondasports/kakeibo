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

/** 支払合計の変更を明細の税プレビューへ反映する。 */
function applyPaidTotalToItems(
  items: ReviewItemValues[],
  selectedReviewDraft: AiExpenseDraft | null,
  amountYenValue: string,
) {
  return applyReviewItemsTaxPreview(items, {
    ...buildReviewTaxEvidence(selectedReviewDraft),
    paidTotalYen: Number(amountYenValue),
  });
}

/** レシートカテゴリの変更を分割可否に応じて明細へ反映する。 */
function applyCategoryChangeToItems(
  items: ReviewItemValues[],
  categoryId: string,
  isCategorySplit: boolean,
) {
  return isCategorySplit
    ? prepareReviewItemsForSubmit(items, categoryId)
    : applyReceiptCategory(items, categoryId);
}

/** レビューフォームの各状態を更新するsetter群。 */
type ReviewFormSetters = {
  setInitializedReviewDraftId: (value: string | null) => void;
  setReviewForm: (
    value: ReviewFormValues | ((current: ReviewFormValues) => ReviewFormValues),
  ) => void;
  setReviewItems: (
    value: ReviewItemValues[] | ((current: ReviewItemValues[]) => ReviewItemValues[]),
  ) => void;
  setIsCategorySplit: (value: boolean) => void;
};

/** 選択下書きが確定したタイミングでフォーム・明細・カテゴリ状態を初期化する。 */
function synchronizeSelectedDraft({
  selectedReviewDraftId,
  selectedReviewDraft,
  localReviewItems,
  selectedReviewDraftDetails,
  initializedReviewDraftId,
  setters,
}: {
  selectedReviewDraftId: string | null;
  selectedReviewDraft: AiExpenseDraft | null;
  localReviewItems: AiExpenseDraftItem[] | undefined;
  selectedReviewDraftDetails: AiExpenseDraftWithItems | null | undefined;
  initializedReviewDraftId: string | null;
  setters: ReviewFormSetters;
}) {
  if (
    !selectedReviewDraft ||
    selectedReviewDraft._id !== selectedReviewDraftId ||
    initializedReviewDraftId === selectedReviewDraft._id
  ) {
    return;
  }
  const initialState = buildInitialReviewState({
    selectedReviewDraft,
    localReviewItems,
    selectedReviewDraftDetails,
  });
  setters.setReviewForm(initialState.form);
  setters.setReviewItems(initialState.items);
  setters.setIsCategorySplit(initialState.isCategorySplit);
  setters.setInitializedReviewDraftId(selectedReviewDraft._id);
}

/** フォーム・明細・カテゴリ分割・初期化IDを初期状態へ戻す。 */
function resetReviewFormValues(setters: ReviewFormSetters) {
  setters.setInitializedReviewDraftId(null);
  setters.setReviewForm(emptyReviewForm);
  setters.setReviewItems([]);
  setters.setIsCategorySplit(false);
}

/** フォーム項目の変更を反映し、金額・カテゴリに応じて明細を更新する。 */
function applyReviewFieldChange({
  setters,
  selectedReviewDraft,
  isCategorySplit,
  field,
  value,
}: {
  setters: ReviewFormSetters;
  selectedReviewDraft: AiExpenseDraft | null;
  isCategorySplit: boolean;
  field: keyof ReviewFormValues;
  value: string;
}) {
  setters.setReviewForm((current) => ({ ...current, [field]: value }));
  if (field === "amountYen") {
    setters.setReviewItems((current) => applyPaidTotalToItems(current, selectedReviewDraft, value));
  }
  if (field === "categoryId") {
    setters.setReviewItems((current) =>
      applyCategoryChangeToItems(current, value, isCategorySplit),
    );
  }
}

/** カテゴリ分割の可否を切り替え、解除時はレシートカテゴリを明細へ反映する。 */
function applyCategorySplitChange(
  setters: ReviewFormSetters,
  receiptCategoryId: string,
  split: boolean,
) {
  setters.setIsCategorySplit(split);
  if (!split) {
    setters.setReviewItems((current) => applyReceiptCategory(current, receiptCategoryId));
  }
}

type ReviewFormStateInput = {
  selectedReviewDraftId: string | null;
  selectedReviewDraft: AiExpenseDraft | null;
  localReviewItems: AiExpenseDraftItem[] | undefined;
  selectedReviewDraftDetails: AiExpenseDraftWithItems | null | undefined;
};

/** 選択下書きに同期するフォームの値・ライフサイクル・フォーム変更ハンドラを管理する。 */
function useReviewFormValues(input: ReviewFormStateInput) {
  const [initializedReviewDraftId, setInitializedReviewDraftId] = useState<string | null>(null);
  const [reviewForm, setReviewForm] = useState<ReviewFormValues>(emptyReviewForm);
  const [reviewItems, setReviewItems] = useState<ReviewItemValues[]>([]);
  const [isCategorySplit, setIsCategorySplit] = useState(false);
  const setters: ReviewFormSetters = {
    setInitializedReviewDraftId,
    setReviewForm,
    setReviewItems,
    setIsCategorySplit,
  };

  synchronizeSelectedDraft({ ...input, initializedReviewDraftId, setters });

  const clearForm = () => resetReviewFormValues(setters);
  const handleReviewFieldChange = (field: keyof ReviewFormValues, value: string) =>
    applyReviewFieldChange({
      setters,
      selectedReviewDraft: input.selectedReviewDraft,
      isCategorySplit,
      field,
      value,
    });
  const handleCategorySplitChange = (split: boolean) =>
    applyCategorySplitChange(setters, reviewForm.categoryId, split);

  return {
    initializedReviewDraftId,
    setInitializedReviewDraftId,
    reviewForm,
    reviewItems,
    isCategorySplit,
    setReviewForm,
    setReviewItems,
    resetForm: clearForm,
    prepareForDraft: clearForm,
    handleReviewFieldChange,
    handleCategorySplitChange,
  };
}

export function useReviewFormState(input: ReviewFormStateInput) {
  const formValues = useReviewFormValues(input);
  const {
    recalculateReviewItems,
    handleReviewItemChange,
    handleAddReviewItem,
    handleRemoveReviewItem,
    handleAssignCategoryToItems,
    handleDiscountTargetChange,
  } = useReviewItemOperations({
    selectedReviewDraft: input.selectedReviewDraft,
    reviewForm: formValues.reviewForm,
    setReviewItems: formValues.setReviewItems,
  });

  return {
    ...formValues,
    recalculateReviewItems,
    handleReviewItemChange,
    handleAddReviewItem,
    handleRemoveReviewItem,
    handleAssignCategoryToItems,
    handleDiscountTargetChange,
  };
}
