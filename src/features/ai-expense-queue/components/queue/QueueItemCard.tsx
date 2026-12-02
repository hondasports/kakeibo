import { Box, Checkbox, Chip, LinearProgress, Stack, Typography } from "@mui/material";
import { documentTypeLabels, getSectionKey } from "../../../receipt-review/components/labels";
import { ReviewReasonChips } from "../../../receipt-review/components/ReviewReasonChips";
import { StatusChip } from "../../../receipt-review/components/StatusChip";
import type { AiExpenseQueueItem } from "../../../../types/aiExpenseQueue";
import { QueueItemActions } from "./QueueItemActions";
import { QueueItemPreviewButton } from "./QueueItemPreviewButton";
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
        <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", minWidth: 0 }}>
          {item.status === "ready" && (
            <Checkbox
              checked={isSelected}
              onChange={(event) => onToggleReadySelection(item.id, event.target.checked)}
              size="small"
              slotProps={{
                input: { "aria-label": `${item.title || secondaryLabel}を登録対象に含める` },
              }}
              sx={{ mt: -0.5 }}
            />
          )}
          <QueueItemPreviewButton
            canPreview={canPreview}
            previewImageDataUrl={item.previewImageDataUrl}
            imageAlt={imageAlt}
            previewButtonLabel={previewButtonLabel}
            onOpen={() => setPreviewOpen(true)}
            onImageError={markImageLoadFailed}
          />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography
              className="ai-expense-queue-item-title"
              sx={{ fontWeight: 700 }}
              title={item.title || secondaryLabel}
            >
              {item.title || secondaryLabel}
            </Typography>
            {item.title && (
              <Typography
                className="ai-expense-queue-item-secondary"
                color="text.secondary"
                title={secondaryLabel}
                variant="body2"
              >
                {secondaryLabel}
              </Typography>
            )}
          </Box>
        </Stack>

        {!canPreview && (
          <Typography color="text.secondary" variant="caption">
            このセッションでは画像を表示できません
          </Typography>
        )}

        {metadata && (
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {metadata}
            </Typography>
            <Chip label={documentTypeLabels[item.documentType]} size="small" variant="outlined" />
            {item.categoryName && (
              <Chip label={item.categoryName} size="small" variant="outlined" />
            )}
          </Stack>
        )}

        <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <StatusChip status={item.status} />
          {item.registrationMode === "totalOnly" ? (
            <Chip label="合計だけで保存" size="small" variant="outlined" />
          ) : null}
          <ReviewReasonChips
            reasons={primaryReviewReason ? [primaryReviewReason] : []}
            status={item.status}
          />
          {reviewReasons.length > 1 && (
            <Chip label={`他${reviewReasons.length - 1}件`} size="small" variant="outlined" />
          )}
        </Stack>

        {item.status === "failed" && item.failureHint && (
          <Typography color="text.secondary" variant="body2">
            {item.failureHint}
          </Typography>
        )}

        {(item.status === "analyzing" || item.status === "registering") && (
          <LinearProgress aria-label={`${secondaryLabel}の処理状況`} />
        )}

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
