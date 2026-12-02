import { api } from "../../../../convex/_generated/api";
import type { Dispatch, SetStateAction } from "react";
import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { AmountBasis } from "../../../../lib/domain/receipt/tax/types";
import type {
  ReviewItemValues,
  AiExpenseDraft,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import {
  applyTaxMutationResultToReview,
  buildReceiptTaxConfirmations,
  buildTaxRateConfirmation,
  reportReviewTaxMutationError,
  type TaxOverrideValues,
} from "../utils/reviewTaxOverrideModel";

/** レビュー明細の税overrideとレシート税設定適用を管理する。 */
export function useReviewTaxOverrides({
  selectedReviewDraftId,
  reviewItems,
  setReviewItems,
  setReviewDraftOverride,
  setReviewError,
}: {
  selectedReviewDraftId: string | null;
  reviewItems: ReviewItemValues[];
  setReviewItems: Dispatch<SetStateAction<ReviewItemValues[]>>;
  setReviewDraftOverride: (
    draft: AiExpenseDraft,
    items: NonNullable<AiExpenseDraft["items"]>,
  ) => void;
  setReviewError: (error: string) => void;
}) {
  const [taxUpdatingItemId, setTaxUpdatingItemId] = useState<string | null>(null);
  const [isApplyingReceiptTax, setIsApplyingReceiptTax] = useState(false);
  const taxOverrideRequestIdRef = useRef(0);
  const updateDraftItemTaxOverrides = useMutation(
    api.aiExpenseDrafts.mutations.updateDraftItemTaxOverrides,
  );
  const applyReceiptTaxSettings = useMutation(
    api.aiExpenseDrafts.mutations.applyReceiptTaxSettings,
  );

  const applyTaxOverride = async (itemId: string, overrides: TaxOverrideValues) => {
    if (!selectedReviewDraftId) {
      return;
    }
    const itemAtRequest = reviewItems.find((item) => item.id === itemId);
    const rateConfirmations = buildTaxRateConfirmation(itemAtRequest, overrides);
    const requestId = ++taxOverrideRequestIdRef.current;
    setTaxUpdatingItemId(itemId);
    setReviewError("");
    try {
      const result = await updateDraftItemTaxOverrides({
        draftId: selectedReviewDraftId as Id<"aiExpenseDrafts">,
        itemId: itemId as Id<"aiExpenseDraftItems">,
        ...overrides,
      });
      if (requestId !== taxOverrideRequestIdRef.current) {
        return;
      }
      applyTaxMutationResultToReview({
        result,
        rateConfirmations,
        setReviewItems,
        setReviewDraftOverride,
      });
    } catch (error) {
      if (requestId !== taxOverrideRequestIdRef.current) {
        return;
      }
      reportReviewTaxMutationError(error, setReviewError);
    } finally {
      if (requestId === taxOverrideRequestIdRef.current) {
        setTaxUpdatingItemId(null);
      }
    }
  };

  const handleApplyReceiptTaxSettings = async () => {
    if (!selectedReviewDraftId) {
      return;
    }
    const requestId = ++taxOverrideRequestIdRef.current;
    const itemsAtRequest = reviewItems;
    setIsApplyingReceiptTax(true);
    setReviewError("");
    try {
      const result = await applyReceiptTaxSettings({
        draftId: selectedReviewDraftId as Id<"aiExpenseDrafts">,
      });
      if (requestId !== taxOverrideRequestIdRef.current) {
        return;
      }
      applyTaxMutationResultToReview({
        result,
        rateConfirmations: buildReceiptTaxConfirmations(itemsAtRequest, result.items),
        setReviewItems,
        setReviewDraftOverride,
      });
    } catch (error) {
      if (requestId !== taxOverrideRequestIdRef.current) {
        return;
      }
      reportReviewTaxMutationError(error, setReviewError);
    } finally {
      if (requestId === taxOverrideRequestIdRef.current) {
        setIsApplyingReceiptTax(false);
      }
    }
  };

  return {
    taxUpdatingItemId,
    isApplyingReceiptTax,
    handleTaxRateChange: (itemId: string, taxRatePercent: 0 | 8 | 10 | null) =>
      void applyTaxOverride(
        itemId,
        taxRatePercent === 0 ? { taxRatePercent, amountBasis: "tax_included" } : { taxRatePercent },
      ),
    handleAmountBasisChange: (itemId: string, amountBasis: AmountBasis) =>
      void applyTaxOverride(itemId, { amountBasis }),
    handleConfirmItemTax: (itemId: string, taxRatePercent: 0 | 8 | 10, amountBasis: AmountBasis) =>
      void applyTaxOverride(itemId, { taxRatePercent, amountBasis }),
    handleApplyReceiptTaxSettings: () => void handleApplyReceiptTaxSettings(),
  };
}
