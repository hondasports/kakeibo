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

type ReviewGuidance = ReturnType<typeof getReviewGuidance>[number];
type ReviewJudgment = ReturnType<typeof judgeReviewFormAmountAndTax>;
type ReviewTaxPreview = ReturnType<typeof buildReviewTaxPreview>;

/** 金額入力を数値の支払総額へ変換する。 */
function parsePaidTotalYen(amountYen: string) {
  return amountYen.trim() !== "" && Number.isFinite(Number(amountYen))
    ? Number(amountYen)
    : undefined;
}

/** 税プレビューから表示用の明細・下書き・税モデル状態を導出する。 */
function deriveReviewTaxState({
  preview,
  sourceDraft,
  sourceItems,
}: {
  preview: ReviewTaxPreview;
  sourceDraft: AiExpenseDraft | null;
  sourceItems: ReviewItemValues[];
}) {
  // 税サマリのない応答では、個別修正で確定した登録額を再描画だけで上書きしない。
  const items = sourceDraft?.taxSummaries?.length ? preview.items : sourceItems;
  const draft = sourceDraft ? { ...sourceDraft, taxSummaries: preview.taxSummaries } : null;
  return {
    draft,
    items,
    taxModelActive: draft ? hasReceiptTaxMetadata(draft, items) : false,
  };
}

/** レビュー案内を必須・推奨・レシート単位・明細単位へ分ける。 */
function groupReviewGuidance(guidance: ReviewGuidance[]) {
  return {
    receiptGuidance: guidance.filter((issue) => issue.scope === "receipt"),
    recommendations: guidance.filter((issue) => !issue.required && issue.scope !== "receipt"),
    required: guidance.filter((issue) => issue.required),
    specificGuidance: guidance.filter((issue) => issue.scope !== "receipt"),
  };
}

/** 金額・税判定から確認状態と件数を導出する。 */
function deriveReviewCheckState({
  judgment,
  recommendations,
  requiredCount,
}: {
  judgment: ReviewJudgment;
  recommendations: ReviewGuidance[];
  requiredCount: number;
}) {
  const checks = judgment.checks;
  const matchedButUnresolved =
    judgment.status === "unresolved" &&
    checks.amount.status === "matched" &&
    checks.taxRate.status === "matched";
  // 金額が一致し登録額も決まっていれば、確認の案内・件数・結果カードを出さず一致の表示だけにする（Issue #1563）。
  const amountConfirmed =
    judgment.status === "resolved" && checks.amount.status === "matched" && requiredCount === 0;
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
  const recommendationCount = amountConfirmed
    ? 0
    : recommendations.length +
      checkUncomparableCount +
      Number(
        printedTaxMismatch && !recommendations.some((issue) => issue.taxSummaryIndex !== undefined),
      );

  return {
    amountConfirmed,
    basisConflictItemCount,
    checkMismatchCount,
    checks,
    fixCount: requiredCount + checkMismatchCount,
    matchedButUnresolved,
    printedTaxMismatch,
    recommendationCount,
    unresolvedTaxItemCount: amountConfirmed ? 0 : judgment.unresolvedTaxItemCount,
  };
}

/** 画面上部へ集約表示する案内だけを選ぶ。 */
function deriveBannerGuidance({
  itemTargets,
  matchedButUnresolved,
  specificGuidance,
}: {
  itemTargets: Set<string>;
  matchedButUnresolved: boolean;
  specificGuidance: ReviewGuidance[];
}) {
  return specificGuidance.filter(
    (issue) =>
      issue.taxSummaryIndex !== undefined ||
      (issue.required && issue.target !== "items" && !itemTargets.has(issue.target)) ||
      (matchedButUnresolved && !isUnrelatedToAmountTaxGuidanceId(issue.id)),
  );
}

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
  const paidTotalYen = parsePaidTotalYen(form.amountYen);
  const preview = useMemo(
    () =>
      buildReviewTaxPreview(sourceItems, {
        ...buildReviewTaxEvidence(sourceDraft),
        paidTotalYen,
      }),
    [sourceItems, paidTotalYen, sourceDraft],
  );
  const taxState = deriveReviewTaxState({ preview, sourceDraft, sourceItems });
  const guidance = getReviewGuidance(form, taxState.items, taxState.draft);
  const guidanceGroups = groupReviewGuidance(guidance);
  const totalOnly = effectiveReviewMode(form) === "totalOnly";
  const judgment = judgeReviewFormAmountAndTax(
    {
      ...(sourceDraft ?? { documentType: form.documentType, reviewReasons: [] }),
      items: persistedReviewItems ?? sourceDraft?.items,
    },
    form,
    sourceItems,
  );
  const checkState = deriveReviewCheckState({
    judgment,
    recommendations: guidanceGroups.recommendations,
    requiredCount: guidanceGroups.required.length,
  });
  const bannerGuidance = deriveBannerGuidance({
    itemTargets: new Set(taxState.items.map((item) => item.id)),
    matchedButUnresolved: checkState.matchedButUnresolved,
    specificGuidance: guidanceGroups.specificGuidance,
  });
  const busy = reviewSubmitting || taxUpdatingItemId != null;
  const unavailable = isReviewDraftLoading || isReviewDraftNotFound || categories.length === 0;
  const submitLabel = getReviewSubmitLabel({
    requiredCount: guidanceGroups.required.length,
    totalOnly,
    checkMismatchCount: checkState.checkMismatchCount,
    recommendationCount: checkState.recommendationCount,
  });

  return {
    amountConfirmed: checkState.amountConfirmed,
    bannerGuidance,
    basisConflictItemCount: checkState.basisConflictItemCount,
    busy,
    categoryNames: new Map(categories.map((category) => [category._id, category.name])),
    checks: checkState.checks,
    checkMismatchCount: checkState.checkMismatchCount,
    draft: taxState.draft,
    fixCount: checkState.fixCount,
    guidance,
    items: taxState.items,
    judgment,
    printedTaxMismatch: checkState.printedTaxMismatch,
    products: taxState.items.filter((item) => !isDiscountLine(item.itemName, item.lineType)),
    recommendationCount: checkState.recommendationCount,
    recommendations: guidanceGroups.recommendations,
    receiptGuidance: guidanceGroups.receiptGuidance,
    required: guidanceGroups.required,
    submitLabel,
    taxModelActive: taxState.taxModelActive,
    totalOnly,
    unavailable,
    unresolvedTaxItemCount: checkState.unresolvedTaxItemCount,
  };
}
