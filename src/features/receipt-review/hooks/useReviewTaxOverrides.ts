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

/** 最新requestだけを反映する税mutationを実行する。 */
async function runGuardedTaxMutation<T>({
  applyResult,
  beginLoading,
  endLoading,
  mutate,
  requestId,
  requestIdRef,
  setReviewError,
}: {
  applyResult: (result: T) => void;
  beginLoading: () => void;
  endLoading: () => void;
  mutate: () => Promise<T>;
  requestId: number;
  requestIdRef: { current: number };
  setReviewError: (error: string) => void;
}) {
  beginLoading();
  setReviewError("");
  try {
    const result = await mutate();
    if (requestId !== requestIdRef.current) {
      return;
    }
    applyResult(result);
  } catch (error) {
    if (requestId !== requestIdRef.current) {
      return;
    }
    reportReviewTaxMutationError(error, setReviewError);
  } finally {
    if (requestId === requestIdRef.current) {
      endLoading();
    }
  }
}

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

  /** 明細1件の税overrideを保存して最新応答だけを画面へ反映する。 */
  const applyTaxOverride = async (itemId: string, overrides: TaxOverrideValues) => {
    if (!selectedReviewDraftId) {
      return;
    }
    const itemAtRequest = reviewItems.find((item) => item.id === itemId);
    const rateConfirmations = buildTaxRateConfirmation(itemAtRequest, overrides);
    const requestId = ++taxOverrideRequestIdRef.current;
    await runGuardedTaxMutation({
      applyResult: (result: Awaited<ReturnType<typeof updateDraftItemTaxOverrides>>) =>
        applyTaxMutationResultToReview({
          result,
          rateConfirmations,
          setReviewItems,
          setReviewDraftOverride,
        }),
      beginLoading: () => setTaxUpdatingItemId(itemId),
      endLoading: () => setTaxUpdatingItemId(null),
      mutate: () =>
        updateDraftItemTaxOverrides({
          draftId: selectedReviewDraftId as Id<"aiExpenseDrafts">,
          itemId: itemId as Id<"aiExpenseDraftItems">,
          ...overrides,
        }),
      requestId,
      requestIdRef: taxOverrideRequestIdRef,
      setReviewError,
    });
  };

  /** レシート全体の税設定を適用して最新応答だけを画面へ反映する。 */
  const handleApplyReceiptTaxSettings = async () => {
    if (!selectedReviewDraftId) {
      return;
    }
    const requestId = ++taxOverrideRequestIdRef.current;
    const itemsAtRequest = reviewItems;
    await runGuardedTaxMutation({
      applyResult: (result: Awaited<ReturnType<typeof applyReceiptTaxSettings>>) =>
        applyTaxMutationResultToReview({
          result,
          rateConfirmations: buildReceiptTaxConfirmations(itemsAtRequest, result.items),
          setReviewItems,
          setReviewDraftOverride,
        }),
      beginLoading: () => setIsApplyingReceiptTax(true),
      endLoading: () => setIsApplyingReceiptTax(false),
      mutate: () =>
        applyReceiptTaxSettings({
          draftId: selectedReviewDraftId as Id<"aiExpenseDrafts">,
        }),
      requestId,
      requestIdRef: taxOverrideRequestIdRef,
      setReviewError,
    });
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
