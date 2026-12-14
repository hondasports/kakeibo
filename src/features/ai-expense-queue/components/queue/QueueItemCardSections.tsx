import { Box, Checkbox, Chip, LinearProgress, Stack, Typography } from "@mui/material";
import { documentTypeLabels } from "../../../receipt-review/components/labels";
import { ReviewReasonChips } from "../../../receipt-review/components/ReviewReasonChips";
import { StatusChip } from "../../../receipt-review/components/StatusChip";
import type { AiExpenseQueueItem } from "../../../../types/aiExpenseQueue";
import { QueueItemPreviewButton } from "./QueueItemPreviewButton";

/** 登録選択・画像プレビュー・明細タイトルを表示する。 */
export function QueueItemHeaderRow({
  canPreview,
  imageAlt,
  isSelected,
  item,
  previewButtonLabel,
  secondaryLabel,
  onImageError,
  onOpenPreview,
  onToggleReadySelection,
}: {
  canPreview: boolean;
  imageAlt: string;
  isSelected: boolean;
  item: AiExpenseQueueItem;
  previewButtonLabel: string;
  secondaryLabel: string;
  onImageError: () => void;
  onOpenPreview: () => void;
  onToggleReadySelection: (itemId: string, checked: boolean) => void;
}) {
  return (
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
        onOpen={onOpenPreview}
        onImageError={onImageError}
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
  );
}

/** 画像なし・失敗・処理中の補足表示をまとめる。 */
export function QueueItemNoticeSection({
  canPreview,
  item,
  secondaryLabel,
}: {
  canPreview: boolean;
  item: AiExpenseQueueItem;
  secondaryLabel: string;
}) {
  return (
    <>
      {!canPreview && (
        <Typography color="text.secondary" variant="caption">
          このセッションでは画像を表示できません
        </Typography>
      )}
      {item.status === "failed" && item.failureHint && (
        <Typography color="text.secondary" variant="body2">
          {item.failureHint}
        </Typography>
      )}
      {item.status === "ready" && item.autoRegistrationError && (
        <Typography color="error" variant="body2">
          {item.autoRegistrationError}
        </Typography>
      )}
      {(item.status === "analyzing" || item.status === "registering") && (
        <LinearProgress aria-label={`${secondaryLabel}の処理状況`} />
      )}
    </>
  );
}

/** 金額・日付・書類種別・カテゴリを表示する。 */
export function QueueItemMetadataRow({
  item,
  metadata,
}: {
  item: AiExpenseQueueItem;
  metadata: string;
}) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
      <Typography variant="body2" sx={{ fontWeight: 700 }}>
        {metadata}
      </Typography>
      <Chip label={documentTypeLabels[item.documentType]} size="small" variant="outlined" />
      {item.categoryName && <Chip label={item.categoryName} size="small" variant="outlined" />}
    </Stack>
  );
}

/** 状態・保存形式・レビュー理由を表示する。 */
export function QueueItemStatusRow({
  item,
  primaryReviewReason,
  reviewReasonCount,
}: {
  item: AiExpenseQueueItem;
  primaryReviewReason?: string;
  reviewReasonCount: number;
}) {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap" }}>
      <StatusChip status={item.status} />
      {item.registrationMode === "totalOnly" ? (
        <Chip label="合計だけで保存" size="small" variant="outlined" />
      ) : null}
      <ReviewReasonChips
        reasons={primaryReviewReason ? [primaryReviewReason] : []}
        status={item.status}
      />
      {reviewReasonCount > 1 && (
        <Chip label={`他${reviewReasonCount - 1}件`} size="small" variant="outlined" />
      )}
    </Stack>
  );
}
