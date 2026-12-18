import { api } from "../../../../convex/_generated/api";
import type { Dispatch, SetStateAction } from "react";
import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { AmountBasis } from "../../../../lib/domain/receipt/tax/types";
import {
  confirmItemAmountBasis,
  confirmItemTaxRate,
} from "../../../../lib/domain/receipt/tax/itemTaxConfirmation";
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
  isLatestRequest,
  setReviewError,
}: {
  applyResult: (result: T) => void;
  beginLoading: () => void;
  endLoading: () => void;
  mutate: () => Promise<T>;
  requestId: number;
  isLatestRequest: (requestId: number) => boolean;
  setReviewError: (error: string) => void;
}) {
  beginLoading();
  setReviewError("");
  try {
    const result = await mutate();
    if (!isLatestRequest(requestId)) {
      return;
    }
    applyResult(result);
  } catch (error) {
    if (!isLatestRequest(requestId)) {
      return;
    }
    reportReviewTaxMutationError(error, setReviewError);
  } finally {
    if (isLatestRequest(requestId)) {
      endLoading();
    }
  }
}

/** 明細の税override実行を税率・価格区分・確定の各ハンドラへ接続する。 */
function buildItemTaxHandlers(
  applyTaxOverride: (itemId: string, overrides: TaxOverrideValues) => Promise<void>,
) {
  return {
    handleTaxRateChange: (itemId: string, taxRatePercent: 0 | 8 | 10 | null) =>
      void applyTaxOverride(
        itemId,
        taxRatePercent === 0 ? { taxRatePercent, amountBasis: "tax_included" } : { taxRatePercent },
      ),
    handleAmountBasisChange: (itemId: string, amountBasis: AmountBasis) =>
      void applyTaxOverride(itemId, { amountBasis }),
    handleConfirmItemTax: (itemId: string, taxRatePercent: 0 | 8 | 10, amountBasis: AmountBasis) =>
      void applyTaxOverride(itemId, { taxRatePercent, amountBasis }),
  };
}

function applyLocalItemTaxOverride(
  item: ReviewItemValues,
  overrides: TaxOverrideValues,
): ReviewItemValues {
  let updated = item;
  if (overrides.taxRatePercent !== undefined) {
    updated = {
      ...confirmItemTaxRate(updated, overrides.taxRatePercent),
      confirmedTaxRatePercent: overrides.taxRatePercent,
    };
  }
  if (overrides.amountBasis !== undefined) {
    updated = {
      ...confirmItemAmountBasis(updated, overrides.amountBasis),
      confirmedAmountBasis: overrides.amountBasis,
    };
  }
  return updated;
}

/** 最新requestだけを有効とする採番と判定のインターフェース。 */
type TaxRequestGuard = {
  beginRequest: () => number;
  isLatestRequest: (requestId: number) => boolean;
};

type ReviewTaxOverrideDeps = {
  selectedReviewDraftId: string | null;
  reviewItems: ReviewItemValues[];
  recalculateItems: (items: ReviewItemValues[]) => ReviewItemValues[];
  setReviewItems: Dispatch<SetStateAction<ReviewItemValues[]>>;
  setReviewDraftOverride: (
    draft: AiExpenseDraft,
    items: NonNullable<AiExpenseDraft["items"]>,
  ) => void;
  setReviewError: (error: string) => void;
};

/** 明細1件の税override保存と各変更ハンドラを管理する。 */
function useItemTaxOverride({
  selectedReviewDraftId,
  reviewItems,
  recalculateItems,
  setReviewItems,
  setReviewDraftOverride,
  setReviewError,
  beginRequest,
  isLatestRequest,
}: ReviewTaxOverrideDeps & TaxRequestGuard) {
  const [taxUpdatingItemId, setTaxUpdatingItemId] = useState<string | null>(null);
  const updateDraftItemTaxOverrides = useMutation(
    api.aiExpenseDrafts.mutations.updateDraftItemTaxOverrides,
  );

  /** 明細1件の税overrideを保存して最新応答だけを画面へ反映する。 */
  const applyTaxOverride = async (itemId: string, overrides: TaxOverrideValues) => {
    if (!selectedReviewDraftId) {
      return;
    }
    const itemAtRequest = reviewItems.find((item) => item.id === itemId);
    if (itemAtRequest && !itemAtRequest.persistedItemId) {
      setReviewItems((current) =>
        recalculateItems(
          current.map((item) =>
            item.id === itemId ? applyLocalItemTaxOverride(item, overrides) : item,
          ),
        ),
      );
      return;
    }
    const rateConfirmations = buildTaxRateConfirmation(itemAtRequest, overrides);
    const requestId = beginRequest();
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
      isLatestRequest,
      setReviewError,
    });
  };

  return {
    taxUpdatingItemId,
    ...buildItemTaxHandlers(applyTaxOverride),
  };
}

/** レシート全体の税設定適用を管理する。 */
function useReceiptTaxSettingsApplication({
  selectedReviewDraftId,
  reviewItems,
  setReviewItems,
  setReviewDraftOverride,
  setReviewError,
  beginRequest,
  isLatestRequest,
}: ReviewTaxOverrideDeps & TaxRequestGuard) {
  const [isApplyingReceiptTax, setIsApplyingReceiptTax] = useState(false);
  const applyReceiptTaxSettings = useMutation(
    api.aiExpenseDrafts.mutations.applyReceiptTaxSettings,
  );

  /** レシート全体の税設定を適用して最新応答だけを画面へ反映する。 */
  const applySettings = async () => {
    if (!selectedReviewDraftId) {
      return;
    }
    const requestId = beginRequest();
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
      isLatestRequest,
      setReviewError,
    });
  };

  return {
    isApplyingReceiptTax,
    handleApplyReceiptTaxSettings: () => void applySettings(),
  };
}

/** レビュー明細の税overrideとレシート税設定適用を管理する。 */
export function useReviewTaxOverrides(deps: ReviewTaxOverrideDeps) {
  const taxOverrideRequestIdRef = useRef(0);
  const beginRequest = () => ++taxOverrideRequestIdRef.current;
  const isLatestRequest = (requestId: number) => taxOverrideRequestIdRef.current === requestId;
  const itemTaxOverride = useItemTaxOverride({ ...deps, beginRequest, isLatestRequest });
  const receiptTaxSettings = useReceiptTaxSettingsApplication({
    ...deps,
    beginRequest,
    isLatestRequest,
  });

  return {
    taxUpdatingItemId: itemTaxOverride.taxUpdatingItemId,
    isApplyingReceiptTax: receiptTaxSettings.isApplyingReceiptTax,
    handleTaxRateChange: itemTaxOverride.handleTaxRateChange,
    handleAmountBasisChange: itemTaxOverride.handleAmountBasisChange,
    handleConfirmItemTax: itemTaxOverride.handleConfirmItemTax,
    handleApplyReceiptTaxSettings: receiptTaxSettings.handleApplyReceiptTaxSettings,
  };
}
