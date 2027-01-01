/**
 * LINE読み取り専用サマリーのコマンド定義の正本。
 * parser・リッチメニュー・クイックリプライはここから受理文字列・表示・送信テキストを引く。
 */

export const LINE_SUMMARY_COMMANDS = {
  week_summary: {
    label: "今週の家計",
    text: "今週",
    aliases: ["サマリー", "家計簿", "合計", "今週の家計"],
  },
  week_expense: { label: "支出", text: "今週の支出", aliases: ["支出合計", "支出"] },
  week_income: { label: "収入", text: "今週の収入", aliases: ["収入合計", "収入"] },
  week_categories: {
    label: "カテゴリ別",
    text: "カテゴリ別",
    aliases: ["カテゴリー別", "内訳"],
  },
  week_trend: { label: "週別推移", text: "週別推移", aliases: ["週次推移", "推移"] },
  help: { label: "使い方", text: "使い方", aliases: ["ヘルプ", "help", "?", "？"] },
  receipt_guide: {
    label: "レシートを送る",
    text: "レシートを送る",
    aliases: ["レシート", "画像を送る"],
  },
} as const;

export type LineSummaryCommandKey = keyof typeof LINE_SUMMARY_COMMANDS;

/** parserが完全一致で受理する文字列（送信テキスト＋別名）。 */
export function lineSummaryAcceptedTexts(key: LineSummaryCommandKey): readonly string[] {
  const definition = LINE_SUMMARY_COMMANDS[key];
  return [definition.text, ...definition.aliases];
}
