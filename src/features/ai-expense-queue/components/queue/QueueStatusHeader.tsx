import { Button, Chip, Stack } from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import type { AiExpenseQueueItem } from "../../../../types/aiExpenseQueue";
import { queueSectionLabels } from "../../../receipt-review/components/labels";

type QueueStatusHeaderProps = {
  groupedItems: {
    processing: AiExpenseQueueItem[];
    ready: AiExpenseQueueItem[];
    needs_review: AiExpenseQueueItem[];
    failed: AiExpenseQueueItem[];
    registered: AiExpenseQueueItem[];
  };
  firstReviewItem?: AiExpenseQueueItem;
  queueDetailsCollapsed?: boolean;
  queueDetailsCollapsible?: boolean;
  queueDetailsId?: string;
  onOpenReview: (itemId: string) => void;
  onToggleQueueDetails?: () => void;
};

export function QueueStatusHeader({
  groupedItems,
  firstReviewItem,
  queueDetailsCollapsed = false,
  queueDetailsCollapsible = false,
  queueDetailsId,
  onOpenReview,
  onToggleQueueDetails,
}: QueueStatusHeaderProps) {
  const reviewCount = groupedItems.needs_review.length;
  const activeItemCount =
    groupedItems.processing.length +
    groupedItems.ready.length +
    groupedItems.needs_review.length +
    groupedItems.failed.length;
  const queueDetailsLabel =
    reviewCount > 0 ? `確認する（${reviewCount}件）` : `下書きを見る（${activeItemCount}件）`;
  const showCollapseToggle = queueDetailsCollapsible && activeItemCount > 0;
  return (
    <Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ alignItems: "stretch" }}>
      <Stack
        className="ai-expense-queue-status-summary"
        direction="row"
        spacing={1}
        sx={{ flex: 1, flexWrap: "wrap", minWidth: 0, width: "100%" }}
      >
        {(
          [
            ["processing", groupedItems.processing.length, "default", true],
            ["needs_review", groupedItems.needs_review.length, "warning", false],
            ["ready", groupedItems.ready.length, "success", false],
            ["failed", groupedItems.failed.length, "error", false],
          ] as const
        )
          .filter(([, count]) => count > 0)
          .map(([status, count, color, outlined]) => (
            <Chip
              color={color}
              key={status}
              label={`${queueSectionLabels[status]} ${count}件`}
              size="small"
              variant={outlined ? "outlined" : "filled"}
            />
          ))}
      </Stack>
      {showCollapseToggle && (
        <Button
          aria-controls={queueDetailsId}
          aria-expanded={!queueDetailsCollapsed}
          aria-label={queueDetailsLabel}
          endIcon={<ExpandMoreIcon />}
          onClick={() => onToggleQueueDetails?.()}
          type="button"
          variant="outlined"
          sx={{
            alignSelf: { xs: "stretch", md: "flex-start" },
            ...(!queueDetailsCollapsed && {
              "& .MuiButton-endIcon": { transform: "rotate(180deg)" },
            }),
          }}
        >
          {queueDetailsLabel}
        </Button>
      )}
      {!queueDetailsCollapsible && firstReviewItem && (
        <Button
          aria-label={`確認する（${reviewCount}件）`}
          onClick={() => onOpenReview(firstReviewItem.id)}
          type="button"
          variant="outlined"
          sx={{ alignSelf: { xs: "stretch", md: "flex-start" } }}
        >
          確認する（{reviewCount}件）
        </Button>
      )}
    </Stack>
  );
}
