import { useCallback, useEffect, useRef, useState } from "react";
import type { AiExpenseQueueItem, AiExpenseQueuePanelProps } from "../../../types/aiExpenseQueue";
import { useAiExpenseQueueData } from "./useAiExpenseQueueData";
import { useBulkRegister } from "./useBulkRegister";
import { useImageUpload } from "./useImageUpload";
import { useQueueDelete } from "./useQueueDelete";
import { useRetry } from "./useRetry";
import { useReviewDialog } from "../../receipt-review/hooks/useReviewDialog";
import { getActiveQueueItemCount } from "../utils/queueContent";

type AiExpenseQueuePanelArgs = Required<
  Pick<AiExpenseQueuePanelProps, "categories" | "initialReviewDrafts">
> &
  Pick<AiExpenseQueuePanelProps, "initialItems" | "initialReviewDraftItems" | "onReviewSubmit">;

/** queue panelが使うupload・queue・登録・review依存を組み立てる。 */
function useAiExpenseQueuePanelDependencies({
  initialItems,
  categories,
  initialReviewDrafts,
  initialReviewDraftItems,
  onReviewSubmit,
}: AiExpenseQueuePanelArgs) {
  const imageUpload = useImageUpload();
  const queueDelete = useQueueDelete();
  const retry = useRetry({
    pendingImageDataUrls: imageUpload.pendingImageDataUrls,
    setPendingImageDataUrls: imageUpload.setPendingImageDataUrls,
  });
  const queueData = useAiExpenseQueueData({
    categories,
    hiddenItemIds: queueDelete.hiddenItemIds,
    initialItems,
    pendingImageDataUrls: imageUpload.pendingImageDataUrls,
    sessionBatches: imageUpload.sessionBatches,
    retryBatchIds: retry.retryBatchIds,
  });
  const bulkRegister = useBulkRegister({
    readyItemIds: queueData.readyItemIds,
  });
  const reviewDialog = useReviewDialog({
    categories,
    initialReviewDrafts,
    initialReviewDraftItems: initialReviewDraftItems ?? {},
    onReviewSubmit,
  });
  return { bulkRegister, imageUpload, queueData, queueDelete, retry, reviewDialog };
}

type AiExpenseQueuePanelDependencies = ReturnType<typeof useAiExpenseQueuePanelDependencies>;

/** SPのキュー操作部の開閉状態を保持し、この画面での画像追加後は自動で開く。 */
function useQueueDetailsDisclosure({
  groupedItems,
  imageUploadVersion,
}: {
  groupedItems: AiExpenseQueuePanelDependencies["queueData"]["groupedItems"];
  imageUploadVersion: number;
}) {
  const activeItemCount = getActiveQueueItemCount(groupedItems);
  const [queueDetailsOpen, setQueueDetailsOpen] = useState(false);
  const openedImageUploadVersionRef = useRef(0);

  useEffect(() => {
    if (activeItemCount === 0) {
      setQueueDetailsOpen(false);
      return;
    }
    if (imageUploadVersion > openedImageUploadVersionRef.current) {
      openedImageUploadVersionRef.current = imageUploadVersion;
      setQueueDetailsOpen(true);
    }
  }, [activeItemCount, imageUploadVersion]);

  const toggleQueueDetails = useCallback(() => {
    setQueueDetailsOpen((open) => !open);
  }, []);

  return { queueDetailsOpen, toggleQueueDetails };
}

/** 自動レビュー対象jobの完了後に必要ならreviewを開く。 */
function useAutoOpenCompletedReview({
  imageUpload,
  queueData,
  reviewDialog,
}: Pick<AiExpenseQueuePanelDependencies, "imageUpload" | "queueData" | "reviewDialog">) {
  const autoReviewJobId = imageUpload.autoReviewJobId;
  const autoReviewJob = queueData.jobs?.find((job) => job._id === autoReviewJobId);
  const selectedReviewDraftId = reviewDialog.selectedReviewDraftId;
  const handleOpenReview = reviewDialog.handleOpenReview;
  const setAutoReviewJobId = imageUpload.setAutoReviewJobId;

  useEffect(() => {
    if (!autoReviewJobId || !autoReviewJob) {
      return;
    }
    if (autoReviewJob.status === "queued" || autoReviewJob.status === "running") {
      return;
    }
    setAutoReviewJobId(null);
    if (
      autoReviewJob.status === "needs_review" &&
      autoReviewJob.draftId &&
      !selectedReviewDraftId
    ) {
      handleOpenReview(autoReviewJob.draftId);
    }
  }, [autoReviewJob, autoReviewJobId, handleOpenReview, selectedReviewDraftId, setAutoReviewJobId]);
}

/** 削除・一括クリア・再解析操作へqueue状態の後始末を結び付ける。 */
function useAiExpenseQueuePanelActions({
  bulkRegister,
  imageUpload,
  queueData,
  queueDelete,
  retry,
}: Pick<
  AiExpenseQueuePanelDependencies,
  "bulkRegister" | "imageUpload" | "queueData" | "queueDelete" | "retry"
>) {
  const wrappedDeleteQueueItem = async (item: AiExpenseQueueItem) => {
    const deleted = await queueDelete.deleteQueueItem(item);
    if (deleted) {
      imageUpload.removeSessionJob(item.jobId ?? item.id);
      bulkRegister.removeFromSelection(item.id);
    }
  };

  const wrappedHandleClearOpenQueue = async () => {
    for (const item of queueData.clearableItems) {
      await wrappedDeleteQueueItem(item);
    }
  };

  const wrappedHandleRetry = async (draftId: string) => {
    await retry.handleRetry(draftId, queueData.jobs);
  };

  const wrappedHandleReanalyze = async (draftId: string) => {
    await retry.handleReanalyze(draftId, queueData.jobs);
  };

  const setRetryError = (error: string) => {
    imageUpload.setUploadError("");
    retry.setRetryError(error);
  };

  return {
    deleteQueueItem: wrappedDeleteQueueItem,
    handleClearOpenQueue: wrappedHandleClearOpenQueue,
    handleReanalyze: wrappedHandleReanalyze,
    handleRetry: wrappedHandleRetry,
    setRetryError,
  };
}

type AiExpenseQueuePanelActions = ReturnType<typeof useAiExpenseQueuePanelActions>;

/** queue panelへ公開する状態と操作を1つのobjectへまとめる。 */
function buildAiExpenseQueuePanelResult(
  {
    bulkRegister,
    imageUpload,
    queueData,
    queueDelete,
    retry,
    reviewDialog,
  }: AiExpenseQueuePanelDependencies,
  actions: AiExpenseQueuePanelActions,
  queueDetailsDisclosure: ReturnType<typeof useQueueDetailsDisclosure>,
) {
  return {
    cameraInputRef: imageUpload.cameraInputRef,
    clearableItems: queueData.clearableItems,
    deletingIds: queueDelete.deletingIds,
    groupedItems: queueData.groupedItems,
    queueDetailsOpen: queueDetailsDisclosure.queueDetailsOpen,
    inputRef: imageUpload.inputRef,
    consentIsLoading: imageUpload.consentIsLoading,
    consentDialogOpen: imageUpload.consentDialogOpen,
    consentStatus: imageUpload.consentStatus,
    isReviewDraftLoading: reviewDialog.isReviewDraftLoading,
    isReviewDraftNotFound: reviewDialog.isReviewDraftNotFound,
    items: queueData.items,
    queueDeleteError: queueDelete.queueDeleteError,
    readyItems: queueData.readyItems,
    sessionBatchSummaries: queueData.sessionBatchSummaries,
    unbatchedReadyItems: queueData.unbatchedReadyItems,
    registeringIds: bulkRegister.registeringIds,
    registeredListStatus: queueData.registeredListStatus,
    loadMoreRegistered: queueData.loadMoreRegistered,
    registrationError: bulkRegister.registrationError,
    registrationErrorDraftIds: bulkRegister.registrationErrorDraftIds,
    registrationSuccess: bulkRegister.registrationSuccess,
    clearRegistrationSuccess: bulkRegister.clearRegistrationSuccess,
    retryError: imageUpload.uploadError || retry.retryError,
    retryInputRef: retry.retryInputRef,
    retryingItemId: retry.retryingItemId,
    reviewError: reviewDialog.reviewError,
    reviewSaveFeedback: reviewDialog.reviewSaveFeedback,
    reviewForm: reviewDialog.reviewForm,
    reviewItems: reviewDialog.reviewItems,
    persistedReviewItems: reviewDialog.persistedReviewItems,
    isCategorySplit: reviewDialog.isCategorySplit,
    reviewSubmitting: reviewDialog.reviewSubmitting,
    selectedReadyIds: bulkRegister.selectedReadyIds,
    selectedReviewDraft: reviewDialog.selectedReviewDraft,
    selectedReviewDraftId: reviewDialog.selectedReviewDraftId,
    setQueueDeleteError: queueDelete.setQueueDeleteError,
    setRetryError: actions.setRetryError,
    handleClearOpenQueue: actions.handleClearOpenQueue,
    handleAcceptConsent: imageUpload.handleAcceptConsent,
    handleAddReviewItem: reviewDialog.handleAddReviewItem,
    handleCloseReview: reviewDialog.handleCloseReview,
    clearReviewSaveFeedback: reviewDialog.clearReviewSaveFeedback,
    handleFilesSelected: imageUpload.handleFilesSelected,
    handleDeclineConsent: imageUpload.handleDeclineConsent,
    handleOpenReview: reviewDialog.handleOpenReview,
    handleRegisterReady: bulkRegister.handleRegisterReady,
    handleRetry: actions.handleRetry,
    handleReanalyze: actions.handleReanalyze,
    handleRetryFileSelected: retry.handleRetryFileSelected,
    handleReviewFieldChange: reviewDialog.handleReviewFieldChange,
    handleReviewItemChange: reviewDialog.handleReviewItemChange,
    handleRemoveReviewItem: reviewDialog.handleRemoveReviewItem,
    handleCategorySplitChange: reviewDialog.handleCategorySplitChange,
    handleAssignCategoryToItems: reviewDialog.handleAssignCategoryToItems,
    handleDiscountTargetChange: reviewDialog.handleDiscountTargetChange,
    handleSubmitReview: reviewDialog.handleSubmitReview,
    handleResetToAiInterpretation: reviewDialog.handleResetToAiInterpretation,
    taxUpdatingItemId: reviewDialog.taxUpdatingItemId,
    handleTaxRateChange: reviewDialog.handleTaxRateChange,
    handleConfirmItemTax: reviewDialog.handleConfirmItemTax,
    handleAmountBasisChange: reviewDialog.handleAmountBasisChange,
    isApplyingReceiptTax: reviewDialog.isApplyingReceiptTax,
    handleApplyReceiptTaxSettings: reviewDialog.handleApplyReceiptTaxSettings,
    handleToggleReadySelection: bulkRegister.handleToggleReadySelection,
    handleToggleQueueDetails: queueDetailsDisclosure.toggleQueueDetails,
    deleteQueueItem: actions.deleteQueueItem,
  };
}

export function useAiExpenseQueuePanel({
  initialItems,
  categories,
  initialReviewDrafts,
  initialReviewDraftItems,
  onReviewSubmit,
}: Required<Pick<AiExpenseQueuePanelProps, "categories" | "initialReviewDrafts">> &
  Pick<AiExpenseQueuePanelProps, "initialItems" | "initialReviewDraftItems" | "onReviewSubmit">) {
  const dependencies = useAiExpenseQueuePanelDependencies({
    initialItems,
    categories,
    initialReviewDrafts,
    initialReviewDraftItems,
    onReviewSubmit,
  });
  const queueDetailsDisclosure = useQueueDetailsDisclosure({
    groupedItems: dependencies.queueData.groupedItems,
    imageUploadVersion: dependencies.imageUpload.imageUploadVersion,
  });
  useAutoOpenCompletedReview(dependencies);
  const actions = useAiExpenseQueuePanelActions(dependencies);

  return buildAiExpenseQueuePanelResult(dependencies, actions, queueDetailsDisclosure);
}
