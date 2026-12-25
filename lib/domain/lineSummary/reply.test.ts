import { describe, expect, it } from "vitest";
import {
  LINE_HELP_MESSAGE,
  LINE_NO_GROUP_MESSAGE,
  LINE_RECEIPT_GUIDE_MESSAGE,
  LINE_SUMMARY_UNAVAILABLE_MESSAGE,
  LINE_UNRESOLVED_GROUP_MESSAGE,
  formatCategoryReply,
  formatNoDataReply,
  formatWeekCategoriesReply,
  formatWeekExpenseReply,
  formatWeekIncomeReply,
  formatWeekSummaryReply,
  formatWeekTrendReply,
} from "./reply";

const weekInput = {
  weekStartDate: "2026-08-10",
  expenseCount: 2,
  expenseTotalYen: 3000,
  incomeCount: 1,
  incomeTotalYen: 180000,
  prevWeekTotalAmountYen: 500,
  byCategory: [
    {
      categoryId: "food",
      categoryName: "食費",
      categoryColor: "#f97316",
      totalAmountYen: 2000,
      count: 1,
    },
    {
      categoryId: "daily",
      categoryName: "日用品",
      categoryColor: "#0ea5e9",
      totalAmountYen: 1000,
      count: 1,
    },
  ],
};

function category(categoryId: string, categoryName: string, totalAmountYen: number, count = 1) {
  return {
    categoryId,
    categoryName,
    categoryColor: "#f97316",
    totalAmountYen,
    count,
  };
}

describe("LINE summary reply formatting", () => {
  it.each([
    { name: "週サマリー", format: formatWeekSummaryReply },
    { name: "カテゴリ別", format: formatWeekCategoriesReply },
  ])("長い$name返信を省略記号込み5000文字に収める", ({ format }) => {
    const text = format({
      ...weekInput,
      byCategory: Array.from({ length: 4 }, (_, index) => ({
        ...weekInput.byCategory[0],
        categoryId: `category-${index}`,
        categoryName: "あ".repeat(2000),
      })),
    });

    expect(text).toHaveLength(5000);
    expect(text.endsWith("…")).toBe(true);
  });

  it("データがある週サマリーは支出・前週差・収入・内訳を数行で返す", () => {
    const text = formatWeekSummaryReply(weekInput);
    expect(text).toBe(
      [
        "今週（8/10〜8/16）の支出: 3,000円（前週 +2,500円）",
        "収入: 180,000円",
        "食費 2,000円・日用品 1,000円",
      ].join("\n"),
    );
  });

  it.each([
    { name: "週サマリー", format: formatWeekSummaryReply },
    { name: "カテゴリ別", format: formatWeekCategoriesReply },
  ])("$nameのカテゴリは上位3件とほかN件に絞る", ({ format }) => {
    const text = format({
      ...weekInput,
      byCategory: [
        category("food", "食費", 5000),
        category("daily", "日用品", 4000),
        category("transport", "交通費", 3000),
        category("books", "書籍", 2000),
        category("eating-out", "外食", 1000),
      ],
    });

    expect(text).toContain("食費 5,000円・日用品 4,000円・交通費 3,000円・ほか2件");
    expect(text).not.toContain("書籍");
    expect(text).not.toContain("外食");
  });

  it("前週の支出データがないときは比較しない", () => {
    const input = { ...weekInput, prevWeekTotalAmountYen: null };

    expect(formatWeekSummaryReply(input)).toContain("前週データなし");
    expect(formatWeekExpenseReply(input)).toContain("前週データなし");
  });

  it("週サマリーは収入とカテゴリがない行を省く", () => {
    expect(
      formatWeekSummaryReply({
        ...weekInput,
        incomeCount: 0,
        incomeTotalYen: 0,
        byCategory: [],
      }),
    ).toBe("今週（8/10〜8/16）の支出: 3,000円（前週 +2,500円）");
  });

  it("週サマリーは支出0件でも収入だけがあるとき支出0円と前週差を返す", () => {
    const text = formatWeekSummaryReply({
      ...weekInput,
      expenseCount: 0,
      expenseTotalYen: 0,
      byCategory: [],
    });

    expect(text).toContain("支出: 0円（前週 −500円）");
    expect(text).toContain("収入: 180,000円");
  });

  it("支出・収入が無い週サマリーは専用の空メッセージにする", () => {
    expect(
      formatWeekSummaryReply({
        ...weekInput,
        expenseCount: 0,
        expenseTotalYen: 0,
        incomeCount: 0,
        incomeTotalYen: 0,
        byCategory: [],
      }),
    ).toBe("今週（8/10〜8/16）の家計データはありません。");
  });

  it("支出・収入・カテゴリ別・カテゴリ名・推移の空データを破綻させない", () => {
    expect(formatWeekExpenseReply({ ...weekInput, expenseCount: 0, expenseTotalYen: 0 })).toBe(
      "今週（8/10〜8/16）の支出データはありません。",
    );
    expect(formatWeekIncomeReply({ ...weekInput, incomeCount: 0, incomeTotalYen: 0 })).toBe(
      "今週（8/10〜8/16）の収入データはありません。",
    );
    expect(formatWeekCategoriesReply({ ...weekInput, expenseCount: 0, byCategory: [] })).toBe(
      "今週（8/10〜8/16）のカテゴリ別支出データはありません。",
    );
    expect(formatCategoryReply(weekInput, "食費", undefined)).toBe(
      "今週の「食費」の支出データはありません。",
    );
    expect(
      formatWeekTrendReply({ weeks: [{ weekStartDate: "2026-08-10", totalAmountYen: 0 }] }),
    ).toBe("直近3週間の支出データはありません。");
    expect(formatNoDataReply("summary", "2026-08-10")).toContain("家計データはありません");
  });

  it("支出・収入・カテゴリ別・推移の個別返信を作る", () => {
    expect(formatWeekExpenseReply(weekInput)).toBe(
      "今週（8/10〜8/16）の支出: 3,000円（2件・前週 +2,500円）",
    );
    expect(formatWeekIncomeReply(weekInput)).toBe("今週（8/10〜8/16）の収入: 180,000円（1件）");
    expect(formatWeekCategoriesReply(weekInput)).toBe(
      ["今週（8/10〜8/16）", "食費 2,000円・日用品 1,000円"].join("\n"),
    );
    expect(formatCategoryReply(weekInput, "食費", weekInput.byCategory[0])).toBe(
      "今週（8/10〜8/16）の食費: 2,000円（1件）",
    );
    expect(
      formatWeekTrendReply({
        weeks: [
          { weekStartDate: "2026-07-20", totalAmountYen: 100 },
          { weekStartDate: "2026-07-27", totalAmountYen: 200 },
          { weekStartDate: "2026-08-03", totalAmountYen: 300 },
          { weekStartDate: "2026-08-10", totalAmountYen: 400 },
        ],
      }),
    ).toBe(
      [
        "直近3週間の支出",
        "・2週前（7/27〜8/2） 200円",
        "・先週（8/3〜8/9） 300円",
        "・今週（8/10〜8/16） 400円",
      ].join("\n"),
    );
  });

  it("使い方案内は4行で読み取り専用の境界を残す", () => {
    expect(LINE_HELP_MESSAGE).toBe(
      [
        "Suzumemoの家計を読み取り専用で確認できます。",
        "今週 / 今週の支出 / 今週の収入 / カテゴリ別 / 週別推移 / カテゴリ名",
        "レシート画像はこのトークへ送れます。確認と登録はWebの入力画面で行います。",
        "LINE上では登録・編集・削除できません。",
      ].join("\n"),
    );
  });

  it("LINE向け案内のアプリ名はSuzumemoにそろえる", () => {
    for (const message of [
      LINE_HELP_MESSAGE,
      LINE_NO_GROUP_MESSAGE,
      LINE_UNRESOLVED_GROUP_MESSAGE,
    ]) {
      expect(message).toContain("Suzumemo");
      expect(message).not.toContain("kakeibo");
    }
  });

  it("グループ未設定メッセージに家計金額を含めない", () => {
    expect(LINE_NO_GROUP_MESSAGE).not.toContain("円");
    expect(LINE_HELP_MESSAGE).not.toContain("円");
    expect(LINE_RECEIPT_GUIDE_MESSAGE).not.toContain("円");
    expect(LINE_RECEIPT_GUIDE_MESSAGE).toContain("レシート画像");
    expect(LINE_HELP_MESSAGE).toContain("レシート画像");
    expect(LINE_HELP_MESSAGE).toContain("Webの入力画面");
    expect(LINE_SUMMARY_UNAVAILABLE_MESSAGE).not.toContain("円");
    expect(LINE_SUMMARY_UNAVAILABLE_MESSAGE).not.toBe(LINE_HELP_MESSAGE);
    expect(LINE_SUMMARY_UNAVAILABLE_MESSAGE).not.toBe(LINE_NO_GROUP_MESSAGE);
  });
});
