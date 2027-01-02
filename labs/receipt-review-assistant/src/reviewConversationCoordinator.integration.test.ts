import { afterEach, describe, expect, it, vi } from "vitest";
import { createReviewConversationCoordinator } from "./reviewConversationCoordinator";

describe("review conversation request scheduling", () => {
  afterEach(() => vi.useRealTimers());

  it("does not start an LLM request while typing or after unrelated edits", async () => {
    vi.useFakeTimers();
    const startRequest = vi.fn().mockResolvedValue(undefined);
    const coordinator = createReviewConversationCoordinator({
      startRequest,
      createRequestId: () => "request-1",
    });

    // Typing has no coordinator event; an unrelated committed edit leaves the question active.
    coordinator.onManualCommit({ questionResolved: false, hasOpenQuestion: true });
    await vi.advanceTimersByTimeAsync(500);

    expect(startRequest).not.toHaveBeenCalled();
  });

  it("debounces consecutive resolutions, skips continuation when all issues are resolved, and lets chat absorb the timer", async () => {
    vi.useFakeTimers();
    const startRequest = vi.fn().mockResolvedValue(undefined);
    const coordinator = createReviewConversationCoordinator({
      startRequest,
      debounceMs: 180,
      createRequestId: () => "request-1",
    });

    coordinator.onManualCommit({ questionResolved: true, hasOpenQuestion: true });
    await vi.advanceTimersByTimeAsync(100);
    coordinator.onManualCommit({ questionResolved: true, hasOpenQuestion: true });
    await vi.advanceTimersByTimeAsync(100);
    expect(startRequest).not.toHaveBeenCalled();

    coordinator.onManualCommit({ questionResolved: true, hasOpenQuestion: false });
    await vi.advanceTimersByTimeAsync(300);
    expect(startRequest).not.toHaveBeenCalled();

    coordinator.onManualCommit({ questionResolved: true, hasOpenQuestion: true });
    const messageRequest = coordinator.sendMessage("  日用品でええで  ");
    await vi.advanceTimersByTimeAsync(200);
    await messageRequest;

    expect(startRequest).toHaveBeenCalledTimes(1);
    expect(startRequest).toHaveBeenCalledWith({
      kind: "message",
      requestId: "request-1",
      message: "日用品でええで",
    });
  });

  it("shares one in-flight request for rapid repeated sends", async () => {
    const resolveRequest: { current?: () => void } = {};
    const startRequest = vi.fn(
      () => new Promise<void>((resolve) => (resolveRequest.current = resolve)),
    );
    const coordinator = createReviewConversationCoordinator({
      startRequest,
      createRequestId: () => "request-1",
    });

    const first = coordinator.sendMessage("続けて");
    const second = coordinator.sendMessage("続けて");
    await Promise.resolve();

    expect(startRequest).toHaveBeenCalledTimes(1);
    resolveRequest.current?.();
    await Promise.all([first, second]);
  });

  it("runs one debounced continuation after an in-flight response is invalidated by a manual resolution", async () => {
    vi.useFakeTimers();
    const resolvers: Array<() => void> = [];
    const startRequest = vi.fn(() => new Promise<void>((resolve) => resolvers.push(resolve)));
    const coordinator = createReviewConversationCoordinator({
      startRequest,
      debounceMs: 180,
      createRequestId: (() => {
        let sequence = 0;
        return () => `request-${++sequence}`;
      })(),
    });

    const first = coordinator.sendMessage("洗剤は日用品で");
    await Promise.resolve();
    coordinator.onManualCommit({ questionResolved: true, hasOpenQuestion: true });
    await vi.advanceTimersByTimeAsync(180);
    expect(startRequest).toHaveBeenCalledTimes(1);

    resolvers[0]?.();
    await first;
    await vi.advanceTimersByTimeAsync(0);

    expect(startRequest).toHaveBeenCalledTimes(2);
    expect(startRequest).toHaveBeenLastCalledWith({ kind: "continue", requestId: "request-2" });
    resolvers[1]?.();
    await vi.runAllTimersAsync();
  });
});
