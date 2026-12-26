import { isValidIsoDateString } from "../week/weekDates";

export const LAB_MESSAGE_LIMIT = 500;
export const LAB_CONTEXT_LIMIT = 8;
export const LAB_ITEM_LIMIT = 40;

export type LabItem = {
  name: string;
  amountYen: number;
  category: string | null;
  memo: string | null;
};

export type LabReceipt = {
  shopName: string;
  date: string;
  totalYen: number | null;
  taxNeedsReview: boolean;
  items: LabItem[];
};

export type LabTurn = {
  kind: "update" | "clarify" | "review";
  message: string;
  edits: { itemNumber: number; category: string | null; memo: string | null; clearMemo: boolean }[];
};

export function registrationIssue(receipt: LabReceipt): string | null {
  if (!receipt.shopName.trim() || receipt.items.length === 0) {
    return "店名か明細を読み取れませんでした。内容が見える画像を添付し直してください。";
  }
  if (!isValidIsoDateString(receipt.date)) {
    return "購入日を読み取れませんでした。日付が見える画像を添付し直してください。";
  }
  if (
    receipt.totalYen === null ||
    !Number.isSafeInteger(receipt.totalYen) ||
    receipt.totalYen <= 0 ||
    receipt.items.some((item) => !item.name.trim() || !Number.isSafeInteger(item.amountYen)) ||
    receipt.items.reduce((sum, item) => sum + item.amountYen, 0) !== receipt.totalYen
  ) {
    return "明細と支払額を照合できません。合計と明細が見える画像を添付し直してください。";
  }
  if (receipt.taxNeedsReview) {
    return "税の内訳を確認できません。税の表示まで見える画像を添付し直してください。";
  }
  if (receipt.items.some((item) => !item.category?.trim())) {
    return "カテゴリが未指定の明細があります。どの明細をどのカテゴリに入れるか教えてください。";
  }
  return null;
}

export function applyChatTurn(receipt: LabReceipt, turn: LabTurn) {
  if (turn.kind === "clarify") return { kind: "clarify" as const, message: turn.message };
  if (turn.kind === "review" && turn.edits.length === 0) {
    const issue = registrationIssue(receipt);
    return issue
      ? { kind: "clarify" as const, message: issue }
      : { kind: "review" as const, receipt };
  }

  const editsByItem = new Map(turn.edits.map((edit) => [edit.itemNumber, edit]));
  if (
    turn.edits.length === 0 ||
    editsByItem.size !== turn.edits.length ||
    turn.edits.some(
      (edit) =>
        !Number.isInteger(edit.itemNumber) ||
        edit.itemNumber < 1 ||
        edit.itemNumber > receipt.items.length ||
        (edit.clearMemo && Boolean(edit.memo?.trim())) ||
        (!edit.category?.trim() && !edit.memo?.trim() && !edit.clearMemo),
    )
  ) {
    return { kind: "clarify" as const, message: "どの明細をどう変更するか教えてください。" };
  }

  const updated = {
    ...receipt,
    items: receipt.items.map((item, index) => {
      const edit = editsByItem.get(index + 1);
      return {
        ...item,
        category: edit?.category?.trim() || item.category,
        memo: edit?.clearMemo ? null : edit?.memo?.trim() || item.memo,
      };
    }),
  };
  if (turn.kind === "review" && !registrationIssue(updated)) {
    return { kind: "review" as const, receipt: updated };
  }
  return {
    kind: "update" as const,
    receipt: updated,
    message: turn.kind === "review" ? (registrationIssue(updated) ?? turn.message) : turn.message,
  };
}
