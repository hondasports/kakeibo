import { useState, type Dispatch, type SetStateAction } from "react";
import type {
  ReviewFormValues,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import type { AiExpenseQueuePanelProps } from "../../../types/aiExpenseQueue";
import type { ReviewSaveFeedback } from "./reviewSubmitTypes";
import { useReviewResetToAiInterpretation } from "./useReviewResetToAiInterpretation";
import { useReviewSubmitHandler } from "./useReviewSubmitHandler";

/** レビュー保存・AI解釈リセット・結果フィードバックの状態を束ねる。 */
export function useReviewSubmit({
  selectedReviewDraftId,
  reviewForm,
  reviewItems,
  categoryName,
  onReviewSubmit,
  onRegister,
  clearSelection,
  resetForm,
  setReviewForm,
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
}) {
  const [reviewError, setReviewError] = useState("");
  const [reviewSaveFeedback, setReviewSaveFeedback] = useState<ReviewSaveFeedback>(null);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const actions = { setReviewError, setReviewSaveFeedback, setReviewSubmitting };
  const { handleSubmitReview } = useReviewSubmitHandler({
    selectedReviewDraftId,
    reviewForm,
    reviewItems,
    categoryName,
    onReviewSubmit,
    onRegister,
    clearSelection,
    resetForm,
    setReviewForm,
    ...actions,
  });
  const { handleResetToAiInterpretation } = useReviewResetToAiInterpretation({
    selectedReviewDraftId,
    clearSelection,
    resetForm,
    ...actions,
  });

  const clearReviewError = () => {
    setReviewError("");
  };

  const clearReviewSaveFeedback = () => {
    setReviewSaveFeedback(null);
  };

  return {
    reviewError,
    reviewSaveFeedback,
    reviewSubmitting,
    setReviewError,
    setReviewSubmitting,
    handleSubmitReview,
    handleResetToAiInterpretation,
    clearReviewError,
    clearReviewSaveFeedback,
  };
}
