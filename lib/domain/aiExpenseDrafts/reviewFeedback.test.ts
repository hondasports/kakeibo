import { describe, expect, it } from "vitest";
import { formatReviewSaveMessage } from "./reviewFeedback";

describe("formatReviewSaveMessage", () => {
  const base = {
    reviewReasons: [],
    shopName: "スーパー北浜",
    amountYen: 4280,
    categoryName: "食費",
  } as const;

  it("自動登録が済んだ下書きは支出への登録を伝える", () => {
    const message = formatReviewSaveMessage({ ...base, status: "registered" });

    expect(message).toContain("保存しました。支出に登録しました。");
    expect(message).toContain("スーパー北浜・4,280円・食費");
    expect(message).not.toContain("登録できます");
  });

  it("自動登録に失敗して ready に残った下書きは失敗を伝え、登録できますとは言わない", () => {
    const message = formatReviewSaveMessage({
      ...base,
      status: "ready",
      autoRegistrationError:
        "カテゴリが削除または無効になっているため、自動登録できませんでした。下書きを開いてカテゴリを選び直してください。",
    });

    expect(message).toContain("保存しました。自動登録できませんでした。");
    expect(message).not.toContain("登録できます。");
  });

  it("失敗理由の無い ready は従来どおり登録できる旨を伝える", () => {
    const message = formatReviewSaveMessage({ ...base, status: "ready" });

    expect(message).toContain("保存しました。登録できます。");
  });

  it("確認待ちに残る下書きは確認ポイントを伝える", () => {
    const message = formatReviewSaveMessage({
      ...base,
      status: "needs_review",
      reviewReasons: ["amount_mismatch"],
    });

    expect(message).toContain("保存しました。確認待ちに残っています。");
    expect(message).toContain("確認ポイント：金額・税内訳の確認が必要");
  });
});
