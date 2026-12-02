import ReplayIcon from "@mui/icons-material/Replay";
import CameraAltIcon from "@mui/icons-material/CameraAlt";
import { Button, Stack } from "@mui/material";
import type { AiExpenseQueueItem } from "../../../../types/aiExpenseQueue";
import { DeleteQueueButton } from "./DeleteQueueButton";

type QueueItemActionProps = {
  item: AiExpenseQueueItem;
  onOpenReview: (itemId: string) => void;
  onRegisterItem: (itemId: string) => void;
  onRetry?: (itemId: string) => void;
  onReanalyze?: (itemId: string) => void;
  onDelete?: (item: AiExpenseQueueItem) => void;
  onReturnToManualInput?: (item: AiExpenseQueueItem) => void;
  isDeleting: boolean;
  isRegistering: boolean;
  isRetrying: boolean;
  canReanalyze: boolean;
};

/** 確認待ち明細の確認・再解析・削除操作を表示する。 */
function NeedsReviewQueueItemActions({
  isDeleting,
  isRetrying,
  item,
  onDelete,
  onOpenReview,
  onReanalyze,
}: QueueItemActionProps) {
  return (
    <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
      <Button
        disabled={isRetrying}
        onClick={() => onOpenReview(item.id)}
        size="small"
        type="button"
        variant="outlined"
      >
        確認する
      </Button>
      {onReanalyze && item.jobId ? (
        <Button
          disabled={isRetrying}
          size="small"
          startIcon={<ReplayIcon fontSize="small" />}
          onClick={() => onReanalyze(item.id)}
          type="button"
          variant="outlined"
        >
          再解析
        </Button>
      ) : null}
      <DeleteQueueButton isDeleting={isDeleting || isRetrying} item={item} onDelete={onDelete} />
    </Stack>
  );
}

/** 解析失敗明細の再解析・再撮影・手入力・削除操作を表示する。 */
function FailedQueueItemActions({
  canReanalyze,
  isDeleting,
  isRetrying,
  item,
  onDelete,
  onReanalyze,
  onRetry,
  onReturnToManualInput,
}: QueueItemActionProps) {
  return (
    <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
      <Button
        disabled={isRetrying || !canReanalyze}
        size="small"
        startIcon={<ReplayIcon fontSize="small" />}
        onClick={() => onReanalyze?.(item.id)}
        type="button"
        variant="outlined"
      >
        再解析
      </Button>
      <Button
        disabled={isRetrying}
        size="small"
        startIcon={<CameraAltIcon fontSize="small" />}
        onClick={() => onRetry?.(item.id)}
        type="button"
        variant="outlined"
      >
        再撮影
      </Button>
      <Button
        disabled={isDeleting}
        onClick={() => onReturnToManualInput?.(item)}
        size="small"
        type="button"
        variant="text"
      >
        手入力へ戻る
      </Button>
      <DeleteQueueButton isDeleting={isDeleting} item={item} onDelete={onDelete} />
    </Stack>
  );
}

/** 登録可能明細の修正・登録・削除操作を表示する。 */
function ReadyQueueItemActions({
  isDeleting,
  isRegistering,
  item,
  onDelete,
  onOpenReview,
  onRegisterItem,
}: QueueItemActionProps) {
  return (
    <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
      <Button
        disabled={isRegistering}
        onClick={() => onOpenReview(item.id)}
        size="small"
        type="button"
        variant="outlined"
      >
        修正する
      </Button>
      <Button
        disabled={isRegistering}
        onClick={() => onRegisterItem(item.id)}
        size="small"
        type="button"
        variant="contained"
      >
        登録する
      </Button>
      <DeleteQueueButton isDeleting={isDeleting} item={item} onDelete={onDelete} />
    </Stack>
  );
}

/** 処理待ち明細の削除操作だけを表示する。 */
function PendingQueueItemActions({ isDeleting, item, onDelete }: QueueItemActionProps) {
  return (
    <DeleteQueueButton
      isDeleting={isDeleting}
      item={item}
      onDelete={onDelete}
      sx={{ alignSelf: "flex-start" }}
    />
  );
}

export function QueueItemActions({
  item,
  onOpenReview,
  onRegisterItem,
  onRetry,
  onReanalyze,
  onDelete,
  onReturnToManualInput,
  isDeleting,
  isRegistering,
  isRetrying,
  canReanalyze,
}: QueueItemActionProps) {
  const canDelete = item.status !== "registered" && item.status !== "registering";

  const actionProps = {
    canReanalyze,
    isDeleting,
    isRegistering,
    isRetrying,
    item,
    onDelete,
    onOpenReview,
    onReanalyze,
    onRegisterItem,
    onRetry,
    onReturnToManualInput,
  };
  if (item.status === "needs_review") {
    return <NeedsReviewQueueItemActions {...actionProps} />;
  }

  if (item.status === "failed") {
    return <FailedQueueItemActions {...actionProps} />;
  }

  if (item.status === "ready") {
    return <ReadyQueueItemActions {...actionProps} />;
  }

  if ((item.status === "queued" || item.status === "analyzing") && canDelete) {
    return <PendingQueueItemActions {...actionProps} />;
  }

  return null;
}
