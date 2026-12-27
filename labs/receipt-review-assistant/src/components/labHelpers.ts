import type { ReceiptReviewChange, ReceiptReviewDraft, ReceiptReviewQuestion } from "../../shared";

export const CAPABILITY_KEY = "receipt-review-lab-capability";
export const CAPABILITY_EXPIRES_KEY = "receipt-review-lab-capability-expires";
export const SESSION_KEY = "receipt-review-lab-session";

export const CATEGORIES = [
  { id: "food", label: "食費" },
  { id: "household", label: "日用品" },
  { id: "transport", label: "交通費" },
  { id: "other", label: "その他" },
] as const;

export const DOCUMENT_TYPE_LABELS: Record<ReceiptReviewDraft["documentType"], string> = {
  receipt: "レシート",
  convenience_payment: "コンビニ払い・払込票",
  unknown: "未判定",
};

export const FIXTURE_OPTIONS = [
  { id: "categoryReview", label: "カテゴリ確認・差額あり（基本シナリオ）" },
  { id: "lowConfidence", label: "低信頼度（店名の確認が必要）" },
  { id: "includedTax", label: "内税（10%・解決済み）" },
  { id: "excludedTax", label: "外税（10%・解決済み）" },
  { id: "discount", label: "値引き明細あり" },
  { id: "userConfirmation", label: "本人確認が必要" },
  { id: "ready", label: "登録可能状態（完了済み）" },
] as const;

export type LabFixtureId = (typeof FIXTURE_OPTIONS)[number]["id"];

export function clearLabStorage() {
  sessionStorage.removeItem(CAPABILITY_KEY);
  sessionStorage.removeItem(CAPABILITY_EXPIRES_KEY);
  sessionStorage.removeItem(SESSION_KEY);
}

export function yen(amount: number | undefined): string {
  return amount === undefined ? "未入力" : `¥${amount.toLocaleString("ja-JP")}`;
}

export function categoryLabel(categoryId: string | undefined): string {
  return CATEGORIES.find((entry) => entry.id === categoryId)?.label ?? "未選択";
}

export function isRegistrationRequest(text: string): boolean {
  return /登録して|確認へ|登録確認/.test(text);
}

export function questionText(draft: ReceiptReviewDraft, question: ReceiptReviewQuestion): string {
  const item = question.itemId ? draft.items.find((entry) => entry.id === question.itemId) : null;
  if (question.reason === "ambiguous_category" && item) {
    if (item.itemName.includes("洗剤")) return `「${item.itemName}」のカテゴリは日用品にしますか？`;
    if (item.itemName.includes("パン")) return `「${item.itemName}」のカテゴリは食費にしますか？`;
    return `「${item.itemName}」のカテゴリを教えてください。`;
  }
  if (question.reason === "amount_mismatch") {
    const sum = draft.items.reduce((acc, entry) => acc + entry.amountYen, 0);
    const total = draft.amountYen ?? 0;
    const diff = Math.abs(total - sum);
    return `明細の合計は${yen(sum)}、支払額は${yen(total)}です。${yen(diff)}の差があるため、支払額を確認してください。`;
  }
  if (question.reason === "missing_required_field") {
    return "登録に必要な項目が不足しています。未入力の項目を入力するか、会話で教えてください。";
  }
  if (question.reason === "multiple_categories") {
    return "複数のカテゴリが含まれています。このまま分けて登録してよいか確認してください。";
  }
  if (question.reason === "low_confidence") {
    return "読み取りの確信度が低い項目があります。内容を確認してください。";
  }
  if (question.reason === "ambiguous_document_type") {
    return "書類種別が未判定です。レシートかコンビニ払い・払込票かを選んでください。";
  }
  return "内容を確認して、修正したい点があれば教えてください。";
}

export function quickRepliesFor(
  draft: ReceiptReviewDraft,
  question: ReceiptReviewQuestion | null,
): string[] {
  if (!question) return [];
  const item = question.itemId ? draft.items.find((entry) => entry.id === question.itemId) : null;
  if (question.reason === "ambiguous_category" && item?.itemName.includes("洗剤")) {
    return ["そう。あとパンは食費で、朝ごはん用とメモして", "はい、日用品にして"];
  }
  if (question.reason === "ambiguous_category" && item?.itemName.includes("パン")) {
    return ["パンは食費で、朝ごはん用とメモして", "食費にして"];
  }
  if (question.reason === "multiple_categories") {
    return ["はい"];
  }
  return [];
}

export function describeChange(change: ReceiptReviewChange, draft: ReceiptReviewDraft): string {
  const { command, before, after } = change;
  if (command.type === "set_header") {
    const fieldLabel =
      command.field === "shopName"
        ? "店名・内容"
        : command.field === "amountYen"
          ? "合計金額"
          : command.field === "date"
            ? "支出日"
            : command.field === "categoryId"
              ? "全体カテゴリ"
              : command.field === "documentType"
                ? "書類種別"
                : command.field === "multiCategoryConfirmed"
                  ? "複数カテゴリ確認"
                  : command.field;
    return `${fieldLabel}: ${String(before ?? "未設定")} → ${String(after ?? "未設定")}`;
  }
  if (command.type === "set_item") {
    const itemName =
      draft.items.find((entry) => entry.id === command.itemId)?.itemName ?? command.itemId;
    const fieldLabel =
      command.field === "categoryId"
        ? "カテゴリ"
        : command.field === "amountYen"
          ? "金額"
          : command.field === "memo"
            ? "メモ"
            : command.field === "itemName"
              ? "商品名"
              : command.field;
    const beforeText =
      command.field === "categoryId"
        ? categoryLabel(before as string | undefined)
        : String(before ?? "未設定");
    const afterText =
      command.field === "categoryId"
        ? categoryLabel(after as string | undefined)
        : String(after ?? "未設定");
    return `${itemName}（${fieldLabel}）: ${beforeText} → ${afterText}`;
  }
  if (command.type === "add_item") {
    return `明細を追加: ${command.item.itemName}（${yen(command.item.amountYen)}）`;
  }
  return `明細を削除: ${command.itemId}`;
}

export function reasonLabel(reason: string): string {
  switch (reason) {
    case "missing_required_field":
      return "必須項目が未入力です";
    case "ambiguous_category":
      return "カテゴリ未設定の明細があります";
    case "amount_mismatch":
      return "明細合計と合計金額に差があります";
    case "multiple_categories":
      return "複数カテゴリの確認が必要です";
    case "low_confidence":
      return "読み取り確信度が低い項目があります";
    case "ambiguous_document_type":
      return "書類種別の確認が必要です";
    case "user_confirmation_required":
      return "内容の本人確認が必要です";
    default:
      return reason;
  }
}
