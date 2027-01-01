import type { AiExpenseDraftFields } from "./aiExpenseDraft";
import type { AiExpenseDraftItemFields } from "./aiExpenseDraftItem";
import type { AiExpenseDraftReviewReason } from "./constants";
import { judgeDraftAmountAndTax } from "./draftAmountTaxJudgment";
import { buildDraftListSummary } from "./listSummary";
import { mergeReviewReasons, nonTaxReviewReasons } from "./reviewReasons";

export function buildDraftReviewState(
  draft: AiExpenseDraftFields,
  items: AiExpenseDraftItemFields[],
  options: {
    reasons: AiExpenseDraftReviewReason[];
    preserveUserConfirmation?: boolean;
  },
) {
  const itemScope = "all_items";
  const judgment = judgeDraftAmountAndTax(
    { ...draft, items: items.map((item) => ({ ...item, _id: item.id })) },
    { itemScope },
  );
  const preserved: AiExpenseDraftReviewReason[] = nonTaxReviewReasons(options.reasons);
  if (options.preserveUserConfirmation && options.reasons.includes("user_confirmation_required"))
    preserved.push("user_confirmation_required");
  const reviewReasons = mergeReviewReasons(preserved, judgment.reasons);
  return {
    status: reviewReasons.length ? ("needs_review" as const) : ("ready" as const),
    reviewReasons,
    listSummary: buildDraftListSummary(draft, items, judgment.status === "resolved", itemScope),
    judgment,
  };
}
