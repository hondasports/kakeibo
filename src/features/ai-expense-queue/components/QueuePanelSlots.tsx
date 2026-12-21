import { Alert, Box } from "@mui/material";
import { useAiExpenseQueuePanelContext } from "../context/AiExpenseQueuePanelContext";
import type { AiExpenseQueueCategory } from "../../../types/aiExpenseQueue";
import { QueueActiveContent, QueueRegisteredContent } from "./QueueContent";
import { QueueEmptyState } from "./QueueEmptyState";
import { QueueHeader } from "./QueueHeader";
import { ReceiptImageConsentDialog } from "./ReceiptImageConsentDialog";
import { ReviewDialog } from "../../receipt-review/components/ReviewDialog";

function queueContentProps(queue: ReturnType<typeof useAiExpenseQueuePanelContext>) {
  return {
    clearableCount: queue.clearableItems.length,
    deletingIds: queue.deletingIds,
    groupedItems: queue.groupedItems,
    queueDetailsOpen: queue.queueDetailsOpen,
    itemCount: queue.items.length,
    readyItems: queue.readyItems,
    registeringIds: queue.registeringIds,
    registrationError: queue.registrationError,
    registrationErrorDraftIds: queue.registrationErrorDraftIds,
    registrationSuccess: queue.registrationSuccess,
    reviewSaveFeedback: queue.reviewSaveFeedback,
    selectedReadyIds: queue.selectedReadyIds,
    onClearOpenQueue: queue.handleClearOpenQueue,
    onClearRegistrationSuccess: queue.clearRegistrationSuccess,
    onClearReviewSaveFeedback: queue.clearReviewSaveFeedback,
    onDeleteQueueItem: queue.deleteQueueItem,
    onOpenReview: queue.handleOpenReview,
    onRegisterReady: queue.handleRegisterReady,
    onRetry: queue.handleRetry,
    onReanalyze: queue.handleReanalyze,
    retryingItemId: queue.retryingItemId,
    sessionBatchSummaries: queue.sessionBatchSummaries,
    unbatchedReadyItems: queue.unbatchedReadyItems,
    onToggleReadySelection: queue.handleToggleReadySelection,
    onToggleQueueDetails: queue.handleToggleQueueDetails,
  };
}

export function QueuePanelHeader({
  className,
  component = "div",
}: {
  className?: string;
  component?: React.ElementType;
}) {
  const queue = useAiExpenseQueuePanelContext();

  return (
    <Box
      aria-labelledby="ai-expense-queue-heading"
      className={className}
      component={component}
      sx={{ maxWidth: "100%", minWidth: 0 }}
    >
      <QueueHeader
        disabled={queue.consentIsLoading}
        inputRef={queue.inputRef}
        cameraInputRef={queue.cameraInputRef}
        retryInputRef={queue.retryInputRef}
        onFilesSelected={queue.handleFilesSelected}
        onRetryFileSelected={queue.handleRetryFileSelected}
      />

      {queue.retryError && (
        <Alert
          severity="error"
          sx={{ mt: 2 }}
          variant="outlined"
          onClose={() => queue.setRetryError("")}
        >
          {queue.retryError}
        </Alert>
      )}

      {queue.queueDeleteError && (
        <Alert
          severity="error"
          sx={{ mt: 2 }}
          variant="outlined"
          onClose={() => queue.setQueueDeleteError("")}
        >
          {queue.queueDeleteError}
        </Alert>
      )}
    </Box>
  );
}

export function QueuePanelActive({ className }: { className?: string }) {
  const queue = useAiExpenseQueuePanelContext();

  return (
    <Box className={className} sx={{ maxWidth: "100%", minWidth: 0 }}>
      {queue.items.length === 0 ? (
        <QueueEmptyState
          addReceiptDisabled={queue.consentIsLoading}
          onAddReceipt={() => queue.inputRef.current?.click()}
        />
      ) : (
        <QueueActiveContent {...queueContentProps(queue)} />
      )}
    </Box>
  );
}

export function QueuePanelRegistered({ className }: { className?: string }) {
  const queue = useAiExpenseQueuePanelContext();

  if (queue.groupedItems.registered.length === 0) {
    return null;
  }

  return (
    <Box className={className} sx={{ maxWidth: "100%", minWidth: 0 }}>
      <QueueRegisteredContent
        deletingIds={queue.deletingIds}
        groupedItems={queue.groupedItems}
        registeringIds={queue.registeringIds}
        selectedReadyIds={queue.selectedReadyIds}
        registeredHasMore={
          queue.registeredListStatus === "CanLoadMore" ||
          queue.registeredListStatus === "LoadingMore"
        }
        registeredIsLoadingMore={queue.registeredListStatus === "LoadingMore"}
        onLoadMoreRegistered={queue.loadMoreRegistered}
        onOpenReview={queue.handleOpenReview}
        onRegisterReady={queue.handleRegisterReady}
        onToggleReadySelection={queue.handleToggleReadySelection}
      />
    </Box>
  );
}

export function QueuePanelDialogs({ categories = [] }: { categories?: AiExpenseQueueCategory[] }) {
  const queue = useAiExpenseQueuePanelContext();

  return (
    <>
      <ReviewDialog
        open={queue.selectedReviewDraftId !== null}
        categories={categories}
        isReviewDraftLoading={queue.isReviewDraftLoading}
        isReviewDraftNotFound={queue.isReviewDraftNotFound}
        selectedReviewDraft={queue.selectedReviewDraft}
        imageDataUrl={
          queue.items.find((item) => item.id === queue.selectedReviewDraftId)?.previewImageDataUrl
        }
        reviewError={queue.reviewError}
        reviewForm={queue.reviewForm}
        reviewItems={queue.reviewItems}
        persistedReviewItems={queue.persistedReviewItems}
        isCategorySplit={queue.isCategorySplit}
        reviewSubmitting={queue.reviewSubmitting}
        onAddItem={queue.handleAddReviewItem}
        onClose={queue.handleCloseReview}
        onFieldChange={queue.handleReviewFieldChange}
        onItemChange={queue.handleReviewItemChange}
        onRemoveItem={queue.handleRemoveReviewItem}
        onCategorySplitChange={queue.handleCategorySplitChange}
        onAssignCategoryToItems={queue.handleAssignCategoryToItems}
        onDiscountTargetChange={queue.handleDiscountTargetChange}
        onSubmit={(registerAfterUpdate, registrationModeOverride) =>
          void queue.handleSubmitReview(registerAfterUpdate, registrationModeOverride)
        }
        onResetToAiInterpretation={() => void queue.handleResetToAiInterpretation()}
        taxUpdatingItemId={queue.taxUpdatingItemId}
        onTaxRateChange={queue.handleTaxRateChange}
        onConfirmItemTax={queue.handleConfirmItemTax}
        onAmountBasisChange={queue.handleAmountBasisChange}
      />

      <ReceiptImageConsentDialog
        open={queue.consentDialogOpen}
        saving={queue.consentStatus === "saving"}
        onAccept={() => void queue.handleAcceptConsent()}
        onDecline={queue.handleDeclineConsent}
      />
    </>
  );
}
