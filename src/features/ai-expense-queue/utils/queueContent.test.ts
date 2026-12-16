import { describe, expect, it } from "vitest";
import type { AiExpenseQueueItem } from "../../../types/aiExpenseQueue";
import { getQueueContentSummary } from "./queueContent";

function makeItem(
  overrides: Partial<AiExpenseQueueItem> & Pick<AiExpenseQueueItem, "id">,
): AiExpenseQueueItem {
  return {
    status: "ready",
    documentType: "receipt",
    ...overrides,
  };
}

const emptyGrouped = {
  processing: [],
  ready: [],
  needs_review: [],
  failed: [],
  registered: [],
};

describe("getQueueContentSummary", () => {
  it("空の状態で全カウント 0、firstReviewItem は undefined", () => {
    const result = getQueueContentSummary({
      groupedItems: emptyGrouped,
      readyItems: [],
      selectedReadyIds: [],
    });
    expect(result.failedCount).toBe(0);
    expect(result.processingCount).toBe(0);
    expect(result.needsReviewCount).toBe(0);
    expect(result.prioritizedReviewItems).toEqual([]);
    expect(result.firstReviewItem).toBeUndefined();
    expect(result.selectedTotalAmountYen).toBe(0);
  });

  it("needs_review を reviewPriority 順にソートする", () => {
    const itemHigh = makeItem({
      id: "low",
      status: "needs_review",
      reviewReasons: ["low_confidence"],
    });
    const itemAmount = makeItem({ id: "amount", status: "needs_review", itemDifferenceYen: 10 });
    const itemCategory = makeItem({
      id: "category",
      status: "needs_review",
      hasUncategorizedItems: true,
    });
    const grouped = { ...emptyGrouped, needs_review: [itemHigh, itemCategory, itemAmount] };

    const result = getQueueContentSummary({
      groupedItems: grouped,
      readyItems: [],
      selectedReadyIds: [],
    });

    expect(result.prioritizedReviewItems.map((item) => item.id)).toEqual([
      "amount",
      "category",
      "low",
    ]);
    expect(result.firstReviewItem?.id).toBe("amount");
  });

  it("選択された ready アイテムの合計金額を計算する", () => {
    const readyItems = [
      makeItem({ id: "a", status: "ready", amountYen: 1000 }),
      makeItem({ id: "b", status: "ready", amountYen: 2500 }),
      makeItem({ id: "c", status: "ready" }),
    ];
    const grouped = { ...emptyGrouped, ready: readyItems };

    const result = getQueueContentSummary({
      groupedItems: grouped,
      readyItems,
      selectedReadyIds: ["a", "c"],
    });

    expect(result.selectedTotalAmountYen).toBe(1000);
  });

  it("選択IDが readyItems に存在しない場合は無視する", () => {
    const readyItems = [makeItem({ id: "a", status: "ready", amountYen: 1000 })];
    const grouped = { ...emptyGrouped, ready: readyItems };

    const result = getQueueContentSummary({
      groupedItems: grouped,
      readyItems,
      selectedReadyIds: ["a", "missing"],
    });

    expect(result.selectedTotalAmountYen).toBe(1000);
  });

  it("amountYen が undefined のアイテムは合計に 0 として扱う", () => {
    const readyItems = [makeItem({ id: "a", status: "ready" })];
    const grouped = { ...emptyGrouped, ready: readyItems };

    const result = getQueueContentSummary({
      groupedItems: grouped,
      readyItems,
      selectedReadyIds: ["a"],
    });

    expect(result.selectedTotalAmountYen).toBe(0);
  });

  it("全セクションの件数を返す", () => {
    const grouped = {
      processing: [makeItem({ id: "p1", status: "analyzing" })],
      ready: [makeItem({ id: "r1", status: "ready" })],
      needs_review: [makeItem({ id: "nr1", status: "needs_review" })],
      failed: [makeItem({ id: "f1", status: "failed" })],
      registered: [makeItem({ id: "reg1", status: "registered" })],
    };

    const result = getQueueContentSummary({
      groupedItems: grouped,
      readyItems: grouped.ready,
      selectedReadyIds: [],
    });

    expect(result.processingCount).toBe(1);
    expect(result.needsReviewCount).toBe(1);
    expect(result.failedCount).toBe(1);
    expect(result.prioritizedReviewItems.map((i) => i.id)).toEqual(["nr1"]);
  });

  it("selectedReadyIds が空なら合計は 0", () => {
    const readyItems = [makeItem({ id: "a", status: "ready", amountYen: 1000 })];
    const grouped = { ...emptyGrouped, ready: readyItems };

    const result = getQueueContentSummary({
      groupedItems: grouped,
      readyItems,
      selectedReadyIds: [],
    });

    expect(result.selectedTotalAmountYen).toBe(0);
  });

  it("負の金額も合計に含む", () => {
    const readyItems = [makeItem({ id: "a", status: "ready", amountYen: -500 })];
    const grouped = { ...emptyGrouped, ready: readyItems };

    const result = getQueueContentSummary({
      groupedItems: grouped,
      readyItems,
      selectedReadyIds: ["a"],
    });

    expect(result.selectedTotalAmountYen).toBe(-500);
  });
});
