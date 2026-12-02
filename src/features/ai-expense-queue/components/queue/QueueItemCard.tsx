import { Box, Stack } from "@mui/material";
import { getSectionKey } from "../../../receipt-review/components/labels";
import type { AiExpenseQueueItem } from "../../../../types/aiExpenseQueue";
import { QueueItemActions } from "./QueueItemActions";
import {
  QueueItemHeaderRow,
  QueueItemMetadataRow,
  QueueItemNoticeSection,
  QueueItemStatusRow,
} from "./QueueItemCardSections";
import { QueueItemPreviewDialog } from "./QueueItemPreviewDialog";
import {
  buildQueueItemImageLabels,
  buildQueueItemMetadata,
  resolveQueueItemReviewReasons,
} from "./queueItemCardModel";
import { useQueueItemPreview } from "./useQueueItemPreview";

type QueueItemCardProps = {
  item: AiExpenseQueueItem;
  isSelected: boolean;
  onToggleReadySelection: (itemId: string, checked: boolean) => void;
  onOpenReview: (itemId: string) => void;
  onRegisterItem: (itemId: string) => void;
  onRetry?: (itemId: string) => void;
  onReanalyze?: (itemId: string) => void;
  onDelete?: (item: AiExpenseQueueItem) => void;
  onReturnToManualInput?: (item: AiExpenseQueueItem) => void;
  isDeleting: boolean;
  isRegistering: boolean;
  isRetrying: boolean;
};

/** AI支出キュー明細の状態・画像・操作を組み立てて表示する。 */
export function QueueItemCard({
  item,
  isSelected,
  onToggleReadySelection,
  onOpenReview,
  onRegisterItem,
  onRetry,
  onReanalyze,
  onDelete,
  onReturnToManualInput,
  isDeleting,
  isRegistering,
  isRetrying,
}: QueueItemCardProps) {
  const { secondaryLabel, imageAlt, previewButtonLabel, previewDialogLabel } =
    buildQueueItemImageLabels(item.fileName);
  const { previewOpen, setPreviewOpen, markImageLoadFailed, canPreview } = useQueueItemPreview(
    item.previewImageDataUrl,
  );
  const metadata = buildQueueItemMetadata(item);
  const { reviewReasons, primaryReviewReason } = resolveQueueItemReviewReasons(item);

  return (
    <Box className={`ai-expense-queue-item ai-expense-queue-item-${getSectionKey(item.status)}`}>
      <Stack spacing={1} sx={{ minWidth: 0, width: "100%" }}>
        <QueueItemHeaderRow
          canPreview={canPreview}
          imageAlt={imageAlt}
          isSelected={isSelected}
          item={item}
          previewButtonLabel={previewButtonLabel}
          secondaryLabel={secondaryLabel}
          onImageError={markImageLoadFailed}
          onOpenPreview={() => setPreviewOpen(true)}
          onToggleReadySelection={onToggleReadySelection}
        />

        <QueueItemNoticeSection
          canPreview={canPreview}
          item={item}
          secondaryLabel={secondaryLabel}
        />

        {metadata && <QueueItemMetadataRow item={item} metadata={metadata} />}

        <QueueItemStatusRow
          item={item}
          primaryReviewReason={primaryReviewReason}
          reviewReasonCount={reviewReasons.length}
        />

        <QueueItemActions
          isDeleting={isDeleting}
          isRegistering={isRegistering}
          item={item}
          onDelete={onDelete}
          onOpenReview={onOpenReview}
          onRegisterItem={onRegisterItem}
          onRetry={onRetry}
          onReanalyze={onReanalyze}
          onReturnToManualInput={onReturnToManualInput}
          isRetrying={isRetrying}
          canReanalyze={canPreview}
        />
      </Stack>

      <QueueItemPreviewDialog
        itemId={item.id}
        open={previewOpen}
        canPreview={canPreview}
        previewImageDataUrl={item.previewImageDataUrl}
        imageAlt={imageAlt}
        previewDialogLabel={previewDialogLabel}
        onClose={() => setPreviewOpen(false)}
        onImageError={markImageLoadFailed}
      />
    </Box>
  );
}
