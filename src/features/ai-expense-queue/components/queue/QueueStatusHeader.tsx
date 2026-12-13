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
  reviewListCollapsed?: boolean;
  reviewListCollapsible?: boolean;
  reviewListId?: string;
  onOpenReview: (itemId: string) => void;
  onToggleReviewList?: () => void;
};

export function QueueStatusHeader({
  groupedItems,
  firstReviewItem,
  reviewListCollapsed = false,
  reviewListCollapsible = false,
  reviewListId,
  onOpenReview,
  onToggleReviewList,
}: QueueStatusHeaderProps) {
  const reviewCount = groupedItems.needs_review.length;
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
      {firstReviewItem && (
        <Button
          aria-controls={reviewListCollapsible ? reviewListId : undefined}
          aria-expanded={reviewListCollapsible ? !reviewListCollapsed : undefined}
          aria-label={
            reviewListCollapsible && !reviewListCollapsed
              ? "確認待ちを閉じる"
              : `確認する（${reviewCount}件）`
          }
          endIcon={reviewListCollapsible ? <ExpandMoreIcon /> : undefined}
          onClick={() => {
            if (reviewListCollapsible) {
              onToggleReviewList?.();
              return;
            }
            onOpenReview(firstReviewItem.id);
          }}
          type="button"
          variant="outlined"
          sx={{
            alignSelf: { xs: "stretch", md: "flex-start" },
            ...(reviewListCollapsible &&
              !reviewListCollapsed && {
                "& .MuiButton-endIcon": { transform: "rotate(180deg)" },
              }),
          }}
        >
          {reviewListCollapsible && !reviewListCollapsed
            ? "確認待ちを閉じる"
            : `確認する（${reviewCount}件）`}
        </Button>
      )}
    </Stack>
  );
}
