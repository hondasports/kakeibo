import { api } from "../../../../convex/_generated/api";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { getDraftItemWindowErrorMessage } from "../utils/draftItemWindowError";
import { getReviewSubmitErrorMessage } from "../../../../lib/domain/aiExpenseDrafts/reviewValidation";
import { getAiExpenseQueueReviewErrorMessage } from "../../../../lib/domain/aiExpenseDrafts/userFacingErrors";
import type {
  ReviewFormValues,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import type { AiExpenseQueuePanelProps } from "../../../types/aiExpenseQueue";
import {
  getReviewDiscountTargetForSubmit,
  prepareReviewItemsForSubmit,
} from "../../../../lib/domain/aiExpenseDrafts/reviewItemCategories";
import { formatReviewSaveMessage } from "../../../../lib/domain/aiExpenseDrafts/reviewFeedback";
import { recordReviewSubmitFailure, type ReviewSubmitStateActions } from "./reviewSubmitTypes";
import type { Dispatch, SetStateAction } from "react";

type PreparedReviewItems = ReturnType<typeof prepareReviewItemsForSubmit>;

/** callback経由の保存payloadへ明細を変換する。 */
function buildCallbackSubmittedItems(submittedItems: PreparedReviewItems) {
  return submittedItems.map((item) => ({
    itemName: item.itemName.trim(),
    confirmedTaxRatePercent: item.confirmedTaxRatePercent,
    lineType: item.lineType,
    amountYen: Number(item.amountYen),
    categoryId: item.categoryId,
  }));
}

/** Convex mutationの保存payloadへ明細を変換する。 */
function buildMutationSubmittedItems(submittedItems: PreparedReviewItems) {
  return submittedItems.map((item) => ({
    ...(item.persistedItemId ? { itemId: item.persistedItemId as Id<"aiExpenseDraftItems"> } : {}),
    discountTarget: getReviewDiscountTargetForSubmit(submittedItems, item) as
      | { itemId: Id<"aiExpenseDraftItems"> }
      | { itemIndex: number }
      | null,
    itemName: item.itemName.trim(),
    confirmedTaxRatePercent: item.confirmedTaxRatePercent,
    lineType: item.lineType,
    amountYen: Number(item.amountYen),
    categoryId: item.categoryId as Id<"categories">,
    confidence: {
      ...item.confidence,
      itemName: 1,
      amountYen: 1,
      categoryId: 1,
    },
    warnings: item.warnings ?? [],
  }));
}

/** レビュー保存を実行し、必要なら登録まで進める。 */
export function useReviewSubmitHandler({
  selectedReviewDraftId,
  reviewForm,
  reviewItems,
  categoryName,
  onReviewSubmit,
  onRegister,
  clearSelection,
  resetForm,
  setReviewForm,
  setReviewSubmitting,
  setReviewError,
  setReviewSaveFeedback,
}: {
  selectedReviewDraftId: string | null;
  reviewForm: ReviewFormValues;
  reviewItems: ReviewItemValues[];
  categoryName?: string;
  onReviewSubmit?: AiExpenseQueuePanelProps["onReviewSubmit"];
  onRegister?: (draftId: string) => void;
  clearSelection: () => void;
  resetForm: () => void;
  setReviewForm: Dispatch<SetStateAction<ReviewFormValues>>;
} & ReviewSubmitStateActions) {
  const updateForReview = useMutation(api.aiExpenseDrafts.mutations.updateForReview);
  const registerReadyDraftsAsExpenseEntries = useMutation(
    api.aiExpenseDrafts.mutations.registerReadyDraftsAsExpenseEntries,
  );

  const handleSubmitReview = async (
    registerAfterUpdate: boolean,
    registrationModeOverride?: ReviewFormValues["registrationMode"],
  ) => {
    if (!selectedReviewDraftId) {
      return;
    }
    const effectiveRegistrationMode = registrationModeOverride;
    const submittedForm = effectiveRegistrationMode
      ? { ...reviewForm, registrationMode: effectiveRegistrationMode }
      : reviewForm;
    if (effectiveRegistrationMode !== undefined) {
      setReviewForm((current) => ({ ...current, registrationMode: effectiveRegistrationMode }));
    }
    const validationError = getReviewSubmitErrorMessage(submittedForm, reviewItems);
    if (validationError) {
      setReviewError(validationError);
      return;
    }
    const amountYen = Number(submittedForm.amountYen);
    const submittedItems = prepareReviewItemsForSubmit(reviewItems, submittedForm.categoryId);

    setReviewSubmitting(true);
    setReviewError("");
    try {
      if (onReviewSubmit) {
        const updated = await onReviewSubmit(
          selectedReviewDraftId,
          {
            documentType: submittedForm.documentType,
            shopName: submittedForm.shopName,
            date: submittedForm.date,
            amountYen,
            categoryId: submittedForm.categoryId,
            registrationMode: submittedForm.registrationMode,
            items: buildCallbackSubmittedItems(submittedItems),
          },
          registerAfterUpdate,
        );
        setReviewSaveFeedback({
          message: formatReviewSaveMessage({
            amountYen,
            categoryName,
            reviewReasons: updated.reviewReasons,
            shopName: submittedForm.shopName,
            status: updated.status === "needs_review" ? "needs_review" : "ready",
          }),
          severity: "success",
        });
        clearSelection();
        resetForm();
      } else {
        const updated = await updateForReview({
          draftId: selectedReviewDraftId as Id<"aiExpenseDrafts">,
          documentType: submittedForm.documentType,
          shopName: submittedForm.shopName,
          date: submittedForm.date,
          amountYen,
          categoryId: submittedForm.categoryId as Id<"categories">,
          registrationMode: submittedForm.registrationMode,
          items: buildMutationSubmittedItems(submittedItems),
        });

        if (registerAfterUpdate) {
          onRegister?.(selectedReviewDraftId);
          await registerReadyDraftsAsExpenseEntries({
            draftIds: [selectedReviewDraftId as Id<"aiExpenseDrafts">],
          });
        }

        setReviewSaveFeedback({
          message: formatReviewSaveMessage({
            amountYen,
            categoryName,
            reviewReasons: updated.reviewReasons ?? [],
            shopName: submittedForm.shopName,
            status: updated.status === "needs_review" ? "needs_review" : "ready",
          }),
          severity: "success",
        });

        clearSelection();
        resetForm();
      }
    } catch (error) {
      recordReviewSubmitFailure(
        error,
        getDraftItemWindowErrorMessage(error) ?? getAiExpenseQueueReviewErrorMessage(),
        { setReviewError, setReviewSaveFeedback },
      );
    } finally {
      setReviewSubmitting(false);
    }
  };

  return { handleSubmitReview };
}
