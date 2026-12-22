import type { Dispatch, SetStateAction } from "react";
import type { SaveFeedbackSeverity } from "../../ui/feedback";

export type ReviewSaveFeedback = {
  message: string;
  severity: SaveFeedbackSeverity;
} | null;

export type ReviewSubmitStateActions = {
  setReviewError: Dispatch<SetStateAction<string>>;
  setReviewSaveFeedback: Dispatch<SetStateAction<ReviewSaveFeedback>>;
  setReviewSubmitting: Dispatch<SetStateAction<boolean>>;
};

/** レビュー保存失敗時のエラーとフィードバックを記録する。 */
export function recordReviewSubmitFailure(
  error: unknown,
  message: string,
  actions: Pick<ReviewSubmitStateActions, "setReviewError" | "setReviewSaveFeedback">,
) {
  console.error("AI expense queue review failed", error);
  actions.setReviewError(message);
  actions.setReviewSaveFeedback({ message, severity: "error" });
}
