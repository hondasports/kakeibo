import type { useAiExpenseQueuePanel } from "../../hooks/useAiExpenseQueuePanel";
import type { AiExpenseQueueItem } from "../../../../types/aiExpenseQueue";
import type { AiExpenseQueueBatchSummary } from "../../types/types";
import type { ReviewSaveFeedback } from "../../../receipt-review/hooks/reviewSubmitTypes";

export type QueueContentProps = {
  clearableCount: number;
  deletingIds: string[];
  groupedItems: ReturnType<typeof useAiExpenseQueuePanel>["groupedItems"];
  queueDetailsOpen: boolean;
  itemCount: number;
  readyItems: AiExpenseQueueItem[];
  sessionBatchSummaries: AiExpenseQueueBatchSummary[];
  unbatchedReadyItems: AiExpenseQueueItem[];
  registeringIds: string[];
  registrationError: string;
  registrationErrorDraftIds: string[];
  registrationSuccess?: { message: string } | null;
  reviewSaveFeedback?: ReviewSaveFeedback;
  selectedReadyIds: string[];
  onClearOpenQueue: () => Promise<void>;
  onClearRegistrationSuccess?: () => void;
  onClearReviewSaveFeedback?: () => void;
  onDeleteQueueItem: ReturnType<typeof useAiExpenseQueuePanel>["deleteQueueItem"];
  onOpenReview: (itemId: string) => void;
  onRegisterReady: (itemIds?: string[]) => Promise<void>;
  onRetry: (draftId: string) => Promise<void>;
  onReanalyze?: (draftId: string) => Promise<void>;
  retryingItemId?: string | null;
  onToggleReadySelection: (itemId: string, checked: boolean) => void;
  onToggleQueueDetails: () => void;
};

export type QueueRegisteredContentProps = Pick<
  QueueContentProps,
  | "deletingIds"
  | "groupedItems"
  | "registeringIds"
  | "selectedReadyIds"
  | "onOpenReview"
  | "onRegisterReady"
  | "onToggleReadySelection"
> & {
  registeredHasMore: boolean;
  registeredIsLoadingMore: boolean;
  onLoadMoreRegistered: () => void;
};
