import { describe, expect, it } from "vitest";
import { parseLineSummaryCommand } from "./commands";
import { lineSummaryAcceptedTexts, type LineSummaryCommandKey } from "./commandDefinitions";

const acceptedTexts: Record<LineSummaryCommandKey, string[]> = {
  week_summary: ["今週", "サマリー", "家計簿", "合計", "今週の家計"],
  week_expense: ["今週の支出", "支出合計", "支出"],
  week_income: ["今週の収入", "収入合計", "収入"],
  week_categories: ["カテゴリ別", "カテゴリー別", "内訳"],
  week_trend: ["週別推移", "週次推移", "推移"],
  help: ["使い方", "ヘルプ", "help", "?", "？"],
  receipt_guide: ["レシートを送る", "レシート", "画像を送る"],
};

describe("LINEコマンド定義", () => {
  it.each(Object.entries(acceptedTexts))("%s の受理文字列は変わらない", (key, texts) => {
    expect([...lineSummaryAcceptedTexts(key as LineSummaryCommandKey)].sort()).toEqual(
      [...texts].sort(),
    );
  });

  it.each(Object.entries(acceptedTexts))(
    "%s の受理文字列は parser で同じ意図になる",
    (key, texts) => {
      for (const text of texts) {
        expect(parseLineSummaryCommand(text)).toEqual({ type: key });
      }
    },
  );
});
