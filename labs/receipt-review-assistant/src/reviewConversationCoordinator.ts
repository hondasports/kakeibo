export type ReviewRequestKind = "continue" | "message";

export interface ReviewRequest {
  kind: ReviewRequestKind;
  requestId: string;
  message?: string;
}

export interface ReviewConversationCoordinatorOptions {
  startRequest: (request: ReviewRequest) => Promise<unknown>;
  debounceMs?: number;
  createRequestId?: () => string;
  onPendingChange?: (pending: boolean) => void;
}

/** Coordinates the UI's two ways of advancing the same review conversation. */
export function createReviewConversationCoordinator({
  startRequest,
  debounceMs = 180,
  createRequestId = defaultRequestId,
  onPendingChange,
}: ReviewConversationCoordinatorOptions) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<unknown> | undefined;
  let disposed = false;
  let continuationQueued = false;

  const clearScheduledRequest = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  const start = (kind: ReviewRequestKind, message?: string) => {
    if (disposed) return Promise.resolve(undefined);
    if (inFlight) return inFlight;

    const request: ReviewRequest = {
      kind,
      requestId: createRequestId(),
      ...(message === undefined ? {} : { message }),
    };
    onPendingChange?.(true);
    inFlight = Promise.resolve()
      .then(() => startRequest(request))
      .finally(() => {
        inFlight = undefined;
        onPendingChange?.(false);
        if (continuationQueued && !disposed) {
          continuationQueued = false;
          timer = setTimeout(() => {
            timer = undefined;
            void start("continue");
          }, 0);
        }
      });
    return inFlight;
  };

  return {
    /** Input changes never call this. Only a committed edit can schedule continuation. */
    onManualCommit({
      questionResolved,
      hasOpenQuestion,
    }: {
      questionResolved: boolean;
      hasOpenQuestion: boolean;
    }) {
      if (!hasOpenQuestion) {
        clearScheduledRequest();
        continuationQueued = false;
        return;
      }
      if (!questionResolved) return;

      clearScheduledRequest();
      timer = setTimeout(() => {
        timer = undefined;
        if (inFlight) {
          continuationQueued = true;
          return;
        }
        void start("continue");
      }, debounceMs);
    },

    /** A user message supersedes any debounced continuation for this state. */
    sendMessage(message: string) {
      const normalizedMessage = message.trim();
      if (!normalizedMessage) return Promise.resolve(undefined);
      clearScheduledRequest();
      continuationQueued = false;
      return start("message", normalizedMessage);
    },

    cancel() {
      clearScheduledRequest();
      continuationQueued = false;
    },

    dispose() {
      disposed = true;
      clearScheduledRequest();
      continuationQueued = false;
    },
  };
}

function defaultRequestId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `review-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
