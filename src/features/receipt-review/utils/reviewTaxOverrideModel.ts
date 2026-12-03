import type { Dispatch, SetStateAction } from "react";
import type { Doc } from "../../../../convex/_generated/dataModel";
import { getAiExpenseQueueReviewErrorMessage } from "../../../../lib/domain/aiExpenseDrafts/userFacingErrors";
import { mapDraftItemsToReviewItems } from "../../../../lib/domain/aiExpenseDrafts/reviewDraftMapping";
import {
  applyReviewItemsTaxPreview,
  buildReviewTaxEvidence,
} from "../../../../lib/domain/aiExpenseDrafts/reviewItemsTaxPreview";
import type {
  AiExpenseDraft,
  AiExpenseDraftItem,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import type { AmountBasis } from "../../../../lib/domain/receipt/tax/types";
import { getDraftItemWindowErrorMessage } from "./draftItemWindowError";
import { mapConvexDraftToAiExpenseDraft } from "./mappers";
import { mergeReviewTaxItems } from "./reviewTaxItemMerge";

export type TaxOverrideValues = {
  taxRatePercent?: 0 | 8 | 10 | null;
  amountBasis?: AmountBasis;
};

export type TaxMutationResult = {
  draft: Doc<"aiExpenseDrafts">;
  items: AiExpenseDraftItem[];
};

/** 税率変更時に確認済み税率として残す明細を作る。 */
export function buildTaxRateConfirmation(
  itemAtRequest: ReviewItemValues | undefined,
  overrides: TaxOverrideValues,
) {
  return itemAtRequest && overrides.taxRatePercent !== undefined
    ? [{ ...itemAtRequest, taxRatePercent: overrides.taxRatePercent }]
    : undefined;
}

/** レシート税設定適用後に確認済み税率として残す明細一覧を作る。 */
export function buildReceiptTaxConfirmations(
  itemsAtRequest: ReviewItemValues[],
  resultItems: AiExpenseDraftItem[],
) {
  return itemsAtRequest.flatMap((item) => {
    const updated = resultItems.find((row) => row._id === item.id);
    return updated?.taxRatePercent != null
      ? [{ ...item, taxRatePercent: updated.taxRatePercent }]
      : [];
  });
}

/** 税更新結果をdraft overrideと税プレビュー済み明細へ反映する。 */
export function applyTaxMutationResultToReview({
  result,
  rateConfirmations,
  setReviewItems,
  setReviewDraftOverride,
}: {
  result: TaxMutationResult;
  rateConfirmations?: Array<
    ReviewItemValues & {
      taxRatePercent: 0 | 8 | 10 | null;
    }
  >;
  setReviewItems: Dispatch<SetStateAction<ReviewItemValues[]>>;
  setReviewDraftOverride: (
    draft: AiExpenseDraft,
    items: NonNullable<AiExpenseDraft["items"]>,
  ) => void;
}) {
  const draft = mapConvexDraftToAiExpenseDraft(result.draft);
  if (draft !== null) {
    setReviewDraftOverride(draft, result.items);
  }
  setReviewItems((current) =>
    applyReviewItemsTaxPreview(
      mergeReviewTaxItems(current, mapDraftItemsToReviewItems(result.items), rateConfirmations),
      {
        ...buildReviewTaxEvidence(result.draft),
        paidTotalYen: result.draft.amountYen,
      },
    ),
  );
}

/** 税更新失敗をログとレビューエラーへ記録する。 */
export function reportReviewTaxMutationError(
  error: unknown,
  setReviewError: (error: string) => void,
) {
  console.error("AI expense queue review failed", error);
  setReviewError(getDraftItemWindowErrorMessage(error) ?? getAiExpenseQueueReviewErrorMessage());
}
