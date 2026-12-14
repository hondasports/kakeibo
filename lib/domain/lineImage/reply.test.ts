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

  it("自動登録できたときは登録済みであることを伝える", () => {
    const reviewUrl = "https://suzumemo.test/weeks/current/input";
    const reply = formatLineImageDraftCreatedReply(reviewUrl, "registered");
    expect(reply).toContain("登録");
    expect(reply).toContain(reviewUrl);
    expect(reply).not.toContain("確認が必要");
  });

  it("確認が必要な下書きのときは確認導線を伝える", () => {
    const reviewUrl = "https://suzumemo.test/weeks/current/input";
    const reply = formatLineImageDraftCreatedReply(reviewUrl, "not_ready");
    expect(reply).toContain("確認が必要");
    expect(reply).not.toContain("登録してください");
  });

  it("自動登録に失敗したときは手動登録の導線を伝える", () => {
    const reviewUrl = "https://suzumemo.test/weeks/current/input";
    const reply = formatLineImageDraftCreatedReply(reviewUrl, "failed");
    expect(reply).toContain("自動登録できませんでした");
    expect(reply).toContain(reviewUrl);
  });
});
