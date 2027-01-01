import { describe, expect, it } from "vitest";
import {
  HISTORY_ENTRY_TYPES,
  HISTORY_SORT_ORDERS,
} from "../../../../lib/domain/expenseSearch/filter";
import { EMPTY_EXPENSE_SEARCH_FORM } from "./searchParams";
import {
  describeSearchFilters,
  ENTRY_TYPE_OPTIONS,
  SORT_ORDER_OPTIONS,
  hasSearchCondition,
  summarizeSearchQuery,
} from "./searchFilterLabels";

describe("describeSearchFilters", () => {
  it("適用中の条件を表示順のラベルにする", () => {
    const chips = describeSearchFilters(
      {
        ...EMPTY_EXPENSE_SEARCH_FORM,
        entryType: "expense",
        shopQuery: "北浜",
        categoryId: "c1",
        minAmountYen: "1000",
        maxAmountYen: "5000",
        startDate: "2026-10-01",
      },
      "食費",
    );
    expect(chips).toEqual([
      { key: "entryType", label: "支出" },
      { key: "shopQuery", label: "キーワード: 北浜" },
      { key: "categoryId", label: "カテゴリ: 食費" },
      { key: "minAmountYen", label: "1,000円以上" },
      { key: "maxAmountYen", label: "5,000円以下" },
      { key: "dateRange", label: "2026-10-01〜指定なし" },
    ]);
  });

  it("条件が無ければ空配列", () => {
    expect(describeSearchFilters(EMPTY_EXPENSE_SEARCH_FORM)).toEqual([]);
  });
});

describe("hasSearchCondition", () => {
  it("絞り込みが1つ以上あるときだけ true（並び順だけ・空白だけのキーワードは false）", () => {
    expect(hasSearchCondition(EMPTY_EXPENSE_SEARCH_FORM)).toBe(false);
    expect(hasSearchCondition({ ...EMPTY_EXPENSE_SEARCH_FORM, sortOrder: "amountDesc" })).toBe(
      false,
    );
    expect(hasSearchCondition({ ...EMPTY_EXPENSE_SEARCH_FORM, shopQuery: "   " })).toBe(false);
    expect(hasSearchCondition({ ...EMPTY_EXPENSE_SEARCH_FORM, shopQuery: "北浜" })).toBe(true);
    expect(hasSearchCondition({ ...EMPTY_EXPENSE_SEARCH_FORM, entryType: "income" })).toBe(true);
  });
});

describe("summarizeSearchQuery", () => {
  const categoryNames = new Map([["c1", "食費"]]);

  it("query を人が読める要約にし、生のquery文字列を含めない", () => {
    const query = "type=expense&categoryId=c1&from=2026-10-01&to=2026-10-31";
    const summary = summarizeSearchQuery(query, categoryNames);
    expect(summary).toBe("支出、カテゴリ: 食費、2026-10-01〜2026-10-31");
    expect(summary).not.toContain("categoryId=");
  });

  it("並び順が既定以外なら要約に含める", () => {
    expect(summarizeSearchQuery("q=%E5%8C%97%E6%B5%9C&sort=amountDesc", categoryNames)).toBe(
      "キーワード: 北浜、金額が大きい順",
    );
  });

  it("未分類・解決できないカテゴリ・読み込み中を区別する", () => {
    expect(summarizeSearchQuery("categoryId=__uncategorized__", categoryNames)).toBe(
      "カテゴリ: 未分類",
    );
    expect(summarizeSearchQuery("categoryId=gone", categoryNames)).toBe("カテゴリ: 不明");
    expect(summarizeSearchQuery("categoryId=c1", undefined)).toBe("カテゴリ: 読み込み中");
  });

  it("無効化済みカテゴリには注記を付ける", () => {
    expect(
      summarizeSearchQuery("categoryId=old", new Map([["old", "旧カテゴリ（無効化済み）"]])),
    ).toBe("カテゴリ: 旧カテゴリ（無効化済み）");
  });
});

describe("選択肢の定義", () => {
  it("種別と並び順の選択肢は domain の値を順序どおりに網羅し、文言を変えない", () => {
    expect(ENTRY_TYPE_OPTIONS.map((option) => option.value)).toEqual([...HISTORY_ENTRY_TYPES]);
    expect(ENTRY_TYPE_OPTIONS.map((option) => option.label)).toEqual(["すべて", "支出", "収入"]);
    expect(SORT_ORDER_OPTIONS.map((option) => option.value)).toEqual([...HISTORY_SORT_ORDERS]);
    expect(SORT_ORDER_OPTIONS.map((option) => option.label)).toEqual([
      "日付が新しい順",
      "日付が古い順",
      "金額が大きい順",
    ]);
  });

  it("適用中チップの種別ラベルは選択肢と同じ文言を使う", () => {
    for (const option of ENTRY_TYPE_OPTIONS.filter((item) => item.value !== "all")) {
      const [chip] = describeSearchFilters({
        ...EMPTY_EXPENSE_SEARCH_FORM,
        entryType: option.value,
      });
      expect(chip?.label).toBe(option.label);
    }
  });
});
