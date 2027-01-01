import type { AiExpenseQueueItem } from "../../../types/aiExpenseQueue";

export function getActiveQueueItemCount(groupedItems: {
  processing: AiExpenseQueueItem[];
  ready: AiExpenseQueueItem[];
  needs_review: AiExpenseQueueItem[];
  failed: AiExpenseQueueItem[];
}) {
  return (
    groupedItems.processing.length +
    groupedItems.ready.length +
    groupedItems.needs_review.length +
    groupedItems.failed.length
  );
}
