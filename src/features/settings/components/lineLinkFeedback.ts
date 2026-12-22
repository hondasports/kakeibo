import {
  LINE_LINK_FEEDBACK_CODES,
  type LineLinkFeedbackCode,
} from "../../../../lib/domain/lineLink/feedback";
import type { SaveFeedbackSeverity } from "../../ui/feedback";

type LineLinkNavigationState = { lineLinkFeedback?: unknown };

export const lineLinkFeedbackMessages: Record<
  LineLinkFeedbackCode,
  { message: string; severity: SaveFeedbackSeverity }
> = {
  success: { message: "LINEアカウントを連携しました", severity: "success" },
  expired: { message: "連携の有効期限が切れました。もう一度お試しください", severity: "error" },
  invalid: { message: "LINE連携を確認できませんでした。もう一度お試しください", severity: "error" },
  conflict: {
    message: "このLINEアカウントはすでに別のアカウントと連携されています",
    severity: "error",
  },
  failed: { message: "LINE連携を完了できませんでした。もう一度お試しください", severity: "error" },
};

export function isLineLinkFeedbackCode(value: string | null): value is LineLinkFeedbackCode {
  return (
    typeof value === "string" && (LINE_LINK_FEEDBACK_CODES as readonly string[]).includes(value)
  );
}

export function getLineLinkNavigationFeedback(state: unknown): LineLinkFeedbackCode | null {
  if (!state || typeof state !== "object") return null;
  const value = (state as LineLinkNavigationState).lineLinkFeedback;
  return typeof value === "string" && isLineLinkFeedbackCode(value) ? value : null;
}
