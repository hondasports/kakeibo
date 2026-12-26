import type { LabReceipt, LabTurn } from "../../../lib/domain/receiptChatLab/model";

export const sampleReceipt: LabReceipt = {
  shopName: "若葉ストア",
  date: "2026-12-26",
  totalYen: 864,
  taxNeedsReview: false,
  items: [
    { name: "食パン", amountYen: 324, category: null, memo: null },
    { name: "キッチンペーパー", amountYen: 540, category: "日用品", memo: null },
  ],
};

export const sampleEditMessage = "パンは食費にして、朝ごはん用ってメモして。";
export const sampleReviewMessage = "それで登録して。";

export async function respondToSample({ message }: { message: string }): Promise<LabTurn> {
  const text = message
    .normalize("NFKC")
    .trim()
    .replace(/[。！!]+$/u, "");
  switch (text) {
    case "パンは食費にして、朝ごはん用ってメモして":
    case "食パンの分類を食費に変えて、備考に朝ごはん用と残して":
      return {
        kind: "update",
        message: "食パンを食費に分けて、「朝ごはん用」とメモしました。",
        edits: [{ itemNumber: 1, category: "食費", memo: "朝ごはん用", clearMemo: false }],
      };
    case "それで登録して":
    case "この内容で登録して":
    case "登録して":
      return { kind: "review", message: "登録内容を確認できます。", edits: [] };
    default:
      return {
        kind: "clarify",
        message: "サンプルでは用意された例文を試せます。「例文を入力」から続けてください。",
        edits: [],
      };
  }
}
