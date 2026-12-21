import { describe, expect, it } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { validateExpenseItems, type ExpenseItemEntryInput } from "./expenseItems";

// テスト用: 文字列リテラルを Id<"categories"> として扱うヘルパー
const catId = (s: string) => s as Id<"categories">;

describe("validateExpenseItems", () => {
  const validItem: ExpenseItemEntryInput = {
    categoryId: catId("cat-food"),
    amountYen: "2000",
    title: "食料品",
  };

  it("差額が0円の場合、difference: 0 で success: true を返す", () => {
    const result = validateExpenseItems({
      sourceAmount: 5000,
      items: [
        { categoryId: catId("cat-food"), amountYen: "3000", title: "食費" },
        { categoryId: catId("cat-daily"), amountYen: "2000", title: "日用品" },
      ],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.difference).toBe(0);
    }
  });

  it("差額がプラス（未配分）の場合、difference > 0 で success: true を返す", () => {
    const result = validateExpenseItems({
      sourceAmount: 5000,
      items: [
        { categoryId: catId("cat-food"), amountYen: "3000", title: "食費" },
        { categoryId: catId("cat-daily"), amountYen: "1500", title: "日用品" },
      ],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.difference).toBe(500);
    }
  });

  it("差額がマイナス（超過）の場合、success: false と difference を返す", () => {
    const result = validateExpenseItems({
      sourceAmount: 5000,
      items: [
        { categoryId: catId("cat-food"), amountYen: "3000", title: "食費" },
        { categoryId: catId("cat-daily"), amountYen: "2500", title: "日用品" },
      ],
    });
    expect(result.success).toBe(false);
    if (!result.success && result.reason === "amount_exceeded") {
      expect(result.difference).toBe(-500);
    }
    if (!result.success) {
      expect(result.reason).toBe("amount_exceeded");
    }
  });

  it("項目リストが空の場合、success: false を返す", () => {
    const result = validateExpenseItems({
      sourceAmount: 5000,
      items: [],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.reason).toBe("no_items");
    }
  });

  it("いずれかの項目にバリデーションエラーがある場合、項目ごとの画面用メッセージを返す", () => {
    const result = validateExpenseItems({
      sourceAmount: 5000,
      items: [
        { categoryId: "", amountYen: "3000", title: "食費" },
        { categoryId: catId("cat-daily"), amountYen: "2000", title: "日用品" },
      ],
    });
    expect(result).toEqual({
      success: false,
      reason: "item_errors",
      itemErrors: [{ categoryId: "カテゴリを選ぶと保存できます" }, {}],
    });
  });

  it("sourceAmount が未指定（undefined）の場合、差額チェックをスキップして success: true", () => {
    const result = validateExpenseItems({
      sourceAmount: undefined,
      items: [validItem],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.difference).toBeNull();
    }
  });
});
