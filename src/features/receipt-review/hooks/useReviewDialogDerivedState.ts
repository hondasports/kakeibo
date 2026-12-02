import { useMemo } from "react";
import type {
  AiExpenseDraft,
  ReviewFormValues,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import { countActionableUncomparable } from "../../../../lib/domain/aiExpenseDrafts/reviewChecks";
import { judgeReviewFormAmountAndTax } from "../../../../lib/domain/aiExpenseDrafts/reviewFormJudgment";
import {
  effectiveReviewMode,
  getReviewGuidance,
} from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";
import { isUnrelatedToAmountTaxGuidanceId } from "../../../../lib/domain/aiExpenseDrafts/reviewJudgment";
import {
  buildReviewTaxEvidence,
  buildReviewTaxPreview,
} from "../../../../lib/domain/aiExpenseDrafts/reviewItemsTaxPreview";
import { getReviewSubmitLabel } from "../components/ReviewDialogActions";
import { isDiscountLine } from "../../../../lib/domain/receipt/discountItems";
import { hasReceiptTaxMetadata } from "../../../../lib/domain/receipt/tax/draftTaxMapping";
import type { AiExpenseQueueCategory } from "../../../types/aiExpenseQueue";

/** レビューダイアログの表示用判定値を導出する。 */
export function useReviewDialogDerivedState({
  selectedReviewDraft: sourceDraft,
  reviewForm: form,
  reviewItems: sourceItems,
  persistedReviewItems,
  categories,
  reviewSubmitting,
  taxUpdatingItemId,
  isReviewDraftLoading,
  isReviewDraftNotFound,
}: {
  selectedReviewDraft: AiExpenseDraft | null;
  reviewForm: ReviewFormValues;
  reviewItems: ReviewItemValues[];
  persistedReviewItems?: AiExpenseDraft["items"];
  categories: AiExpenseQueueCategory[];
  reviewSubmitting: boolean;
  taxUpdatingItemId?: string | null;
  isReviewDraftLoading: boolean;
  isReviewDraftNotFound: boolean;
}) {
  const paidTotalYen =
    form.amountYen.trim() !== "" && Number.isFinite(Number(form.amountYen))
      ? Number(form.amountYen)
      : undefined;
  const preview = useMemo(
    () =>
      buildReviewTaxPreview(sourceItems, {
        ...buildReviewTaxEvidence(sourceDraft),
        paidTotalYen,
      }),
    [sourceItems, paidTotalYen, sourceDraft],
  );
  // 税サマリのない応答では、個別修正で確定した登録額を再描画だけで上書きしない。
  const items = sourceDraft?.taxSummaries?.length ? preview.items : sourceItems;
  const draft = sourceDraft ? { ...sourceDraft, taxSummaries: preview.taxSummaries } : null;
  const taxModelActive = draft ? hasReceiptTaxMetadata(draft, items) : false;
  const guidance = getReviewGuidance(form, items, draft);
  const required = guidance.filter((issue) => issue.required);
  const recommendations = guidance.filter((issue) => !issue.required && issue.scope !== "receipt");
  const receiptGuidance = guidance.filter((issue) => issue.scope === "receipt");
  const specificGuidance = guidance.filter((issue) => issue.scope !== "receipt");
  const itemTargets = new Set(items.map((item) => item.id));
  const totalOnly = effectiveReviewMode(form) === "totalOnly";
  const judgment = judgeReviewFormAmountAndTax(
    {
      ...(sourceDraft ?? { documentType: form.documentType, reviewReasons: [] }),
      items: persistedReviewItems ?? sourceDraft?.items,
    },
    form,
    sourceItems,
  );
  const checks = judgment.checks;
  const matchedButUnresolved =
    judgment.status === "unresolved" &&
    checks.amount.status === "matched" &&
    checks.taxRate.status === "matched";
  const bannerGuidance = specificGuidance.filter(
    (issue) =>
      issue.taxSummaryIndex !== undefined ||
      (issue.required && issue.target !== "items" && !itemTargets.has(issue.target)) ||
      (matchedButUnresolved && !isUnrelatedToAmountTaxGuidanceId(issue.id)),
  );
  // 金額が一致し登録額も決まっていれば、確認の案内・件数・結果カードを出さず一致の表示だけにする（Issue #1563）。
  const amountConfirmed =
    judgment.status === "resolved" && checks.amount.status === "matched" && required.length === 0;
  const unresolvedTaxItemCount = amountConfirmed ? 0 : judgment.unresolvedTaxItemCount;
  const evidenceOnly = judgment.status === "resolved";
  const basisConflictItemCount = evidenceOnly
    ? 0
    : new Set([
        ...(checks.amount.blockerCode === "basis-conflict"
          ? (checks.amount.affectedItemIds ?? [])
          : []),
        ...(checks.taxRate.blockerCode === "basis-conflict"
          ? (checks.taxRate.affectedItemIds ?? [])
          : []),
      ]).size;
  const printedTaxMismatch = evidenceOnly && checks.taxRate.status === "mismatch";
  const checkMismatchCount =
    Number(checks.amount.status === "mismatch") +
    Number(!printedTaxMismatch && checks.taxRate.status === "mismatch");
  const checkUncomparableCount = countActionableUncomparable(checks, recommendations);
  const fixCount = required.length + checkMismatchCount;
  const recommendationCount = amountConfirmed
    ? 0
    : recommendations.length +
      checkUncomparableCount +
      Number(
        printedTaxMismatch && !recommendations.some((issue) => issue.taxSummaryIndex !== undefined),
      );
  const busy = reviewSubmitting || taxUpdatingItemId != null;
  const unavailable = isReviewDraftLoading || isReviewDraftNotFound || categories.length === 0;
  const submitLabel = getReviewSubmitLabel({
    requiredCount: required.length,
    totalOnly,
    checkMismatchCount,
    recommendationCount,
  });
  const products = items.filter((item) => !isDiscountLine(item.itemName, item.lineType));
  const categoryNames = new Map(categories.map((category) => [category._id, category.name]));

  return {
    amountConfirmed,
    bannerGuidance,
    basisConflictItemCount,
    busy,
    categoryNames,
    checks,
    checkMismatchCount,
    draft,
    fixCount,
    guidance,
    items,
    judgment,
    printedTaxMismatch,
    products,
    recommendationCount,
    recommendations,
    receiptGuidance,
    required,
    submitLabel,
    taxModelActive,
    totalOnly,
    unavailable,
    unresolvedTaxItemCount,
  };
}
