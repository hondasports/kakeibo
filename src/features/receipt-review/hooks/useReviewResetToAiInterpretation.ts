import { api } from "../../../../convex/_generated/api";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { getDraftItemWindowErrorMessage } from "../utils/draftItemWindowError";
import { getAiExpenseQueueReviewErrorMessage } from "../../../../lib/domain/aiExpenseDrafts/userFacingErrors";
import { recordReviewSubmitFailure, type ReviewSubmitStateActions } from "./reviewSubmitTypes";

/** ユーザー補正をAI解釈へ戻す操作を実行する。 */
export function useReviewResetToAiInterpretation({
  selectedReviewDraftId,
  clearSelection,
  resetForm,
  setReviewSubmitting,
  setReviewError,
  setReviewSaveFeedback,
}: {
  selectedReviewDraftId: string | null;
  clearSelection: () => void;
  resetForm: () => void;
} & ReviewSubmitStateActions) {
  const resetReceiptToAiInterpretation = useMutation(
    api.aiExpenseDrafts.mutations.resetReceiptToAiInterpretation,
  );

  const handleResetToAiInterpretation = async () => {
    if (!selectedReviewDraftId) {
      return;
    }

    setReviewSubmitting(true);
    setReviewError("");
    try {
      await resetReceiptToAiInterpretation({
        draftId: selectedReviewDraftId as Id<"aiExpenseDrafts">,
      });
      setReviewSaveFeedback({
        message: "ユーザー補正を解除し、修正前の内容へ戻しました。",
        severity: "success",
      });
      clearSelection();
      resetForm();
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

  return { handleResetToAiInterpretation };
}
