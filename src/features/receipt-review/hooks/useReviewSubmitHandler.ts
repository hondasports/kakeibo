import { api } from "../../../../convex/_generated/api";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { getDraftItemWindowErrorMessage } from "../utils/draftItemWindowError";
import { getReviewSubmitErrorMessage } from "../../../../lib/domain/aiExpenseDrafts/reviewValidation";
import { getAiExpenseQueueReviewErrorMessage } from "../../../../lib/domain/aiExpenseDrafts/userFacingErrors";
import {
  isReviewableDraftStatus,
  type ReviewFormValues,
  type ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import type { AiExpenseQueuePanelProps } from "../../../types/aiExpenseQueue";
import {
  getReviewDiscountTargetForSubmit,
  prepareReviewItemsForSubmit,
} from "../../../../lib/domain/aiExpenseDrafts/reviewItemCategories";
import { formatReviewSaveMessage } from "../../../../lib/domain/aiExpenseDrafts/reviewFeedback";
import { recordReviewSubmitFailure, type ReviewSubmitStateActions } from "./reviewSubmitTypes";
import type { Dispatch, SetStateAction } from "react";

type PreparedReviewItems = ReturnType<typeof prepareReviewItemsForSubmit>;

/** callback経由の保存payloadへ明細を変換する。 */
function buildCallbackSubmittedItems(submittedItems: PreparedReviewItems) {
  return submittedItems.map((item) => ({
    itemName: item.itemName.trim(),
    confirmedTaxRatePercent: item.confirmedTaxRatePercent,
    lineType: item.lineType,
    amountYen: Number(item.amountYen),
    categoryId: item.categoryId,
  }));
}

/** Convex mutationの保存payloadへ明細を変換する。 */
function buildMutationSubmittedItems(submittedItems: PreparedReviewItems) {
  return submittedItems.map((item) => ({
    ...(item.persistedItemId ? { itemId: item.persistedItemId as Id<"aiExpenseDraftItems"> } : {}),
    discountTarget: getReviewDiscountTargetForSubmit(submittedItems, item) as
      | { itemId: Id<"aiExpenseDraftItems"> }
      | { itemIndex: number }
      | null,
    itemName: item.itemName.trim(),
    confirmedTaxRatePercent: item.confirmedTaxRatePercent,
    lineType: item.lineType,
    amountYen: Number(item.amountYen),
    categoryId: item.categoryId as Id<"categories">,
    confidence: {
      ...item.confidence,
      itemName: 1,
      amountYen: 1,
      categoryId: 1,
    },
    warnings: item.warnings ?? [],
  }));
}

/** 登録モードoverrideをフォーム状態と保存payloadへ反映する。 */
function resolveSubmittedReviewForm({
  registrationModeOverride,
  reviewForm,
  setReviewForm,
}: {
  registrationModeOverride?: ReviewFormValues["registrationMode"];
  reviewForm: ReviewFormValues;
  setReviewForm: Dispatch<SetStateAction<ReviewFormValues>>;
}) {
  if (registrationModeOverride !== undefined) {
    setReviewForm((current) => ({ ...current, registrationMode: registrationModeOverride }));
  }
  return registrationModeOverride
    ? { ...reviewForm, registrationMode: registrationModeOverride }
    : reviewForm;
}

/** 保存成功通知を組み立てて表示する。 */
function notifyReviewSaveSuccess({
  amountYen,
  autoRegistrationError,
  categoryName,
  reviewReasons,
  setReviewSaveFeedback,
  status,
  submittedForm,
}: {
  amountYen: number;
  autoRegistrationError?: string;
  categoryName?: string;
  reviewReasons: Parameters<typeof formatReviewSaveMessage>[0]["reviewReasons"];
  setReviewSaveFeedback: ReviewSubmitStateActions["setReviewSaveFeedback"];
  status: Parameters<typeof formatReviewSaveMessage>[0]["status"];
  submittedForm: ReviewFormValues;
}) {
  setReviewSaveFeedback({
    message: formatReviewSaveMessage({
      amountYen,
      autoRegistrationError,
      categoryName,
      reviewReasons,
      shopName: submittedForm.shopName,
      status,
    }),
    severity: "success",
  });
}

/** レビュー保存を実行し、必要なら登録まで進める。 */
type ReviewSubmitExecutorDeps = {
  selectedReviewDraftId: string | null;
  categoryName?: string;
  onReviewSubmit?: AiExpenseQueuePanelProps["onReviewSubmit"];
  onRegister?: (draftId: string) => void;
  clearSelection: () => void;
  resetForm: () => void;
} & Pick<ReviewSubmitStateActions, "setReviewSaveFeedback">;

type ValidatedReviewSubmitInput = {
  amountYen: number;
  registerAfterUpdate: boolean;
  submittedForm: ReviewFormValues;
  submittedItems: PreparedReviewItems;
};

/** callback経由でレビューを保存する関数を作る。 */
function useCallbackReviewSubmit({
  selectedReviewDraftId,
  categoryName,
  onReviewSubmit,
  clearSelection,
  resetForm,
  setReviewSaveFeedback,
}: ReviewSubmitExecutorDeps) {
  return async ({
    amountYen,
    registerAfterUpdate,
    submittedForm,
    submittedItems,
  }: ValidatedReviewSubmitInput) => {
    const submitCallback = onReviewSubmit;
    if (!submitCallback) return;
    const updated = await submitCallback(
      selectedReviewDraftId!,
      {
        documentType: submittedForm.documentType,
        shopName: submittedForm.shopName,
        date: submittedForm.date,
        amountYen,
        categoryId: submittedForm.categoryId,
        registrationMode: submittedForm.registrationMode,
        items: buildCallbackSubmittedItems(submittedItems),
      },
      registerAfterUpdate,
    );
    notifyReviewSaveSuccess({
      amountYen,
      autoRegistrationError: updated.autoRegistrationError,
      categoryName,
      reviewReasons: updated.reviewReasons,
      setReviewSaveFeedback,
      status: updated.status,
      submittedForm,
    });
    clearSelection();
    resetForm();
  };
}

/** Convex mutationでレビュー保存と必要時の登録を行う関数を作る。 */
function useMutationReviewSubmit({
  selectedReviewDraftId,
  categoryName,
  onRegister,
  clearSelection,
  resetForm,
  setReviewSaveFeedback,
}: ReviewSubmitExecutorDeps) {
  const updateForReview = useMutation(api.aiExpenseDrafts.mutations.updateForReview);
  const registerReadyDraftsAsExpenseEntries = useMutation(
    api.aiExpenseDrafts.mutations.registerReadyDraftsAsExpenseEntries,
  );

  return async ({
    amountYen,
    registerAfterUpdate,
    submittedForm,
    submittedItems,
  }: ValidatedReviewSubmitInput) => {
    const updated = await updateForReview({
      draftId: selectedReviewDraftId as Id<"aiExpenseDrafts">,
      documentType: submittedForm.documentType,
      shopName: submittedForm.shopName,
      date: submittedForm.date,
      amountYen,
      categoryId: submittedForm.categoryId as Id<"categories">,
      registrationMode: submittedForm.registrationMode,
      items: buildMutationSubmittedItems(submittedItems),
    });

    if (registerAfterUpdate) {
      onRegister?.(selectedReviewDraftId!);
      await registerReadyDraftsAsExpenseEntries({
        draftIds: [selectedReviewDraftId as Id<"aiExpenseDrafts">],
      });
    }

    notifyReviewSaveSuccess({
      amountYen,
      autoRegistrationError: updated.autoRegistrationError,
      categoryName,
      reviewReasons: updated.reviewReasons ?? [],
      setReviewSaveFeedback,
      // レビュー保存後の下書きは必ずレビュー可能な状態にあり、
      // queued / analyzing にはならない。保険として reviewable でない値は確認待ちと同じ扱いにする。
      status: isReviewableDraftStatus(updated.status) ? updated.status : "needs_review",
      submittedForm,
    });
    clearSelection();
    resetForm();
  };
}

/** 検証済みレビューをcallbackまたはConvex mutationの保存経路で実行する。 */
function useValidatedReviewSubmit(deps: ReviewSubmitExecutorDeps) {
  const submitReviewThroughCallback = useCallbackReviewSubmit(deps);
  const submitReviewThroughMutation = useMutationReviewSubmit(deps);

  const submitValidatedReview = async (input: ValidatedReviewSubmitInput) => {
    if (deps.onReviewSubmit) {
      await submitReviewThroughCallback(input);
      return;
    }
    await submitReviewThroughMutation(input);
  };

  return { submitValidatedReview };
}

type ReviewSubmitHandlerArgs = {
  selectedReviewDraftId: string | null;
  reviewForm: ReviewFormValues;
  reviewItems: ReviewItemValues[];
  categoryName?: string;
  onReviewSubmit?: AiExpenseQueuePanelProps["onReviewSubmit"];
  onRegister?: (draftId: string) => void;
  clearSelection: () => void;
  resetForm: () => void;
  setReviewForm: Dispatch<SetStateAction<ReviewFormValues>>;
} & ReviewSubmitStateActions;

/** フォームと明細を検証し、保存用payloadへ変換する。 */
function prepareReviewSubmission(
  args: ReviewSubmitHandlerArgs,
  registrationModeOverride?: ReviewFormValues["registrationMode"],
) {
  const submittedForm = resolveSubmittedReviewForm({
    registrationModeOverride,
    reviewForm: args.reviewForm,
    setReviewForm: args.setReviewForm,
  });
  const validationError = getReviewSubmitErrorMessage(submittedForm, args.reviewItems);
  if (validationError) {
    args.setReviewError(validationError);
    return null;
  }
  return {
    amountYen: Number(submittedForm.amountYen),
    submittedForm,
    submittedItems: prepareReviewItemsForSubmit(args.reviewItems, submittedForm.categoryId),
  };
}

export function useReviewSubmitHandler(args: ReviewSubmitHandlerArgs) {
  const { submitValidatedReview } = useValidatedReviewSubmit(args);

  /** レビュー内容を検証し、保存失敗を画面状態へ記録する。 */
  const handleSubmitReview = async (
    registerAfterUpdate: boolean,
    registrationModeOverride?: ReviewFormValues["registrationMode"],
  ) => {
    if (!args.selectedReviewDraftId) {
      return;
    }
    const prepared = prepareReviewSubmission(args, registrationModeOverride);
    if (!prepared) {
      return;
    }

    args.setReviewSubmitting(true);
    args.setReviewError("");
    try {
      await submitValidatedReview({ ...prepared, registerAfterUpdate });
    } catch (error) {
      recordReviewSubmitFailure(
        error,
        getDraftItemWindowErrorMessage(error) ?? getAiExpenseQueueReviewErrorMessage(),
        { setReviewError: args.setReviewError, setReviewSaveFeedback: args.setReviewSaveFeedback },
      );
    } finally {
      args.setReviewSubmitting(false);
    }
  };

  return { handleSubmitReview };
}
