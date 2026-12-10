import { describe, expect, it } from "vitest";
import {
  EXPENSE_ENTRY_AMOUNT_MAX,
  EXPENSE_ENTRY_MEMO_MAX_LENGTH,
  EXPENSE_ENTRY_TITLE_MAX_LENGTH,
} from "../expenseEntries/expenseEntryItem";
import { buildEntryFavoriteFields, EntryFavoriteError } from "./entryFavorite";

const ctx = { userId: "user-1", groupId: "group-1" };

describe("buildEntryFavoriteFields", () => {
  it("有効な入力を正規化して永続化フィールドを構築する", () => {
    const result = buildEntryFavoriteFields(
      ctx,
      {
        title: "  いつものスーパー  ",
        categoryId: "cat-1",
        amountYen: 1500,
        memo: "食料品",
      },
      1_700_000_000_000,
    );

    expect(result).toEqual({
      userId: "user-1",
      groupId: "group-1",
      title: "いつものスーパー",
      categoryId: "cat-1",
      amountYen: 1500,
      memo: "食料品",
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
    });
  });

  it("空文字のメモは undefined に正規化する", () => {
    const result = buildEntryFavoriteFields(
      ctx,
      { title: "カフェ", categoryId: "cat-1", amountYen: 500, memo: "" },
      100,
    );

    expect(result.memo).toBeUndefined();
  });

  it("最大文字数・最大金額のちょうど境界値を受け入れる", () => {
    const result = buildEntryFavoriteFields(
      ctx,
      {
        title: "あ".repeat(EXPENSE_ENTRY_TITLE_MAX_LENGTH),
        categoryId: "cat-1",
        amountYen: EXPENSE_ENTRY_AMOUNT_MAX,
        memo: "い".repeat(EXPENSE_ENTRY_MEMO_MAX_LENGTH),
      },
      100,
    );

    expect(result.title).toHaveLength(EXPENSE_ENTRY_TITLE_MAX_LENGTH);
    expect(result.amountYen).toBe(EXPENSE_ENTRY_AMOUNT_MAX);
    expect(result.memo).toHaveLength(EXPENSE_ENTRY_MEMO_MAX_LENGTH);
  });

  it.each(["", "   ", "\t\n"])("店舗名・支払先が空または空白のみ (%j) なら拒否する", (title) => {
    expect(() =>
      buildEntryFavoriteFields(ctx, { title, categoryId: "cat-1", amountYen: 100 }, 100),
    ).toThrow(EntryFavoriteError);
    expect(() =>
      buildEntryFavoriteFields(ctx, { title, categoryId: "cat-1", amountYen: 100 }, 100),
    ).toThrow("店舗名 / 支払先は必須です");
  });

  it("店舗名・支払先が最大文字数を超える場合は拒否する", () => {
    expect(() =>
      buildEntryFavoriteFields(
        ctx,
        {
          title: "あ".repeat(EXPENSE_ENTRY_TITLE_MAX_LENGTH + 1),
          categoryId: "cat-1",
          amountYen: 100,
        },
        100,
      ),
    ).toThrow("店舗名 / 支払先が長すぎます");
  });

  it.each([0, -1, 100.5, Number.NaN, EXPENSE_ENTRY_AMOUNT_MAX + 1])(
    "金額が範囲外または非整数 (%s) なら拒否する",
    (amountYen) => {
      expect(() =>
        buildEntryFavoriteFields(ctx, { title: "店", categoryId: "cat-1", amountYen }, 100),
      ).toThrow("金額は1円以上の整数で入力してください");
    },
  );

  it("メモが最大文字数を超える場合は拒否する", () => {
    expect(() =>
      buildEntryFavoriteFields(
        ctx,
        {
          title: "店",
          categoryId: "cat-1",
          amountYen: 100,
          memo: "あ".repeat(EXPENSE_ENTRY_MEMO_MAX_LENGTH + 1),
        },
        100,
      ),
    ).toThrow("メモが長すぎます");
  });

  it.each(["", "   "])("カテゴリIDが空または空白のみ (%j) なら拒否する", (categoryId) => {
    expect(() =>
      buildEntryFavoriteFields(ctx, { title: "店", categoryId, amountYen: 100 }, 100),
    ).toThrow("カテゴリを選択してください");
  });
});
