import { afterEach, describe, expect, it } from "vitest";
import {
  LINE_IMAGE_REVIEW_PATH,
  buildLineImageReviewUrl,
  formatLineImageAnalysisFailedReply,
  formatLineImageDraftCreatedReply,
} from "./reply";

describe("LINE image reply copy", () => {
  afterEach(() => {
    delete process.env.APP_BASE_URL;
  });

  it("Web確認URLは入力画面へ誘導し、家計金額を含まない", () => {
    process.env.APP_BASE_URL = "https://suzumemo.test/";
    const reviewUrl = buildLineImageReviewUrl();
    expect(reviewUrl).toBe(`https://suzumemo.test${LINE_IMAGE_REVIEW_PATH}`);
    const created = formatLineImageDraftCreatedReply(reviewUrl);
    const failed = formatLineImageAnalysisFailedReply(reviewUrl);
    expect(created).toContain("確認");
    expect(created).toContain(reviewUrl);
    expect(failed).toContain(reviewUrl);
    expect(created).not.toMatch(/\d+円/);
    expect(failed).not.toMatch(/\d+円/);
  });

  it("自動登録を予約したときは登録結果を確定せず案内する", () => {
    const reviewUrl = "https://suzumemo.test/weeks/current/input";
    const reply = formatLineImageDraftCreatedReply(reviewUrl, "auto_registration_scheduled");
    expect(reply).toContain("自動登録します");
    expect(reply).toContain("登録結果はWebで確認できます");
    expect(reply).toContain(reviewUrl);
    expect(reply).not.toContain("登録しました");
    expect(reply).not.toContain("確認が必要");
  });

  it("確認が必要な下書きのときは確認導線を伝える", () => {
    const reviewUrl = "https://suzumemo.test/weeks/current/input";
    const reply = formatLineImageDraftCreatedReply(reviewUrl, "not_ready");
    expect(reply).toContain("確認が必要");
    expect(reply).not.toContain("登録してください");
  });

  it("下書き作成後の再送では登録結果を確定せず受付済みであることを伝える", () => {
    const reviewUrl = "https://suzumemo.test/weeks/current/input";
    const reply = formatLineImageDraftCreatedReply(reviewUrl);
    expect(reply).toContain("受け付けました");
    expect(reply).toContain("自動登録します");
    expect(reply).not.toContain("登録済みです");
    expect(reply).not.toContain("自動登録できませんでした");
  });
});
