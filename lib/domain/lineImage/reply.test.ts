import { afterEach, describe, expect, it } from "vitest";
import {
  LINE_IMAGE_CONSENT_REQUIRED_MESSAGE,
  buildLineImageReviewUrl,
  formatLineImageAnalysisFailedReply,
  formatLineImageDraftCreatedReply,
} from "./reply";
import { CURRENT_WEEK_INPUT_PATH } from "../common/appRoutes";

describe("LINE image reply copy", () => {
  afterEach(() => {
    delete process.env.APP_BASE_URL;
  });

  it("Web確認URLは入力画面へ誘導し、家計金額を含まない", () => {
    process.env.APP_BASE_URL = "https://suzumemo.test/";
    const reviewUrl = buildLineImageReviewUrl();
    expect(reviewUrl).toBe(`https://suzumemo.test${CURRENT_WEEK_INPUT_PATH}`);
    const created = formatLineImageDraftCreatedReply(reviewUrl);
    const failed = formatLineImageAnalysisFailedReply(reviewUrl);
    expect(created).toContain("確認");
    expect(created).toContain(reviewUrl);
    expect(failed).toContain(reviewUrl);
    expect(created).not.toMatch(/\d+円/);
    expect(failed).not.toMatch(/\d+円/);
  });

  it("画像同意案内のアプリ名はSuzumemoにそろえる", () => {
    expect(LINE_IMAGE_CONSENT_REQUIRED_MESSAGE).toContain("Suzumemo");
    expect(LINE_IMAGE_CONSENT_REQUIRED_MESSAGE).not.toContain("kakeibo");
  });
});
