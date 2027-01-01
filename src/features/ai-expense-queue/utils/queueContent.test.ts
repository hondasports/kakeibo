import { describe, expect, it } from "vitest";
import type { AiExpenseQueueItem } from "../../../types/aiExpenseQueue";
import { getActiveQueueItemCount } from "./queueContent";

function makeItems(count: number): AiExpenseQueueItem[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `item-${index}`,
    status: "ready",
    documentType: "receipt",
  }));
}

describe("getActiveQueueItemCount", () => {
  it("processing・ready・needs_review・failed の合計を返す", () => {
    expect(
      getActiveQueueItemCount({
        processing: makeItems(1),
        ready: makeItems(2),
        needs_review: makeItems(3),
        failed: makeItems(4),
      }),
    ).toBe(10);
  });

  it("registered は数えない", () => {
    const groupedItems = {
      processing: makeItems(1),
      ready: makeItems(1),
      needs_review: makeItems(1),
      failed: makeItems(1),
      registered: makeItems(5),
    };
    expect(getActiveQueueItemCount(groupedItems)).toBe(4);
  });

  it("registered だけのときは 0", () => {
    const groupedItems = {
      processing: [],
      ready: [],
      needs_review: [],
      failed: [],
      registered: makeItems(3),
    };
    expect(getActiveQueueItemCount(groupedItems)).toBe(0);
  });
});
