import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LINE_IMAGE_INVALID_MESSAGE, LINE_IMAGE_TOO_LARGE_MESSAGE } from "../lineImage/reply";
import {
  LINE_UNLINKED_GUIDANCE_MESSAGE,
  replyForCompletedImageJob,
  replyForImageSkipReason,
} from "./reply";

beforeEach(() => {
  vi.stubEnv("APP_BASE_URL", "https://suzumemo.test");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("replyForImageSkipReason", () => {
  it("全てのskip理由に対応する応答文を返す", () => {
    expect(replyForImageSkipReason("unlinked")).toBe(LINE_UNLINKED_GUIDANCE_MESSAGE);
    expect(replyForImageSkipReason("no_consent")).toContain("同意");
    expect(replyForImageSkipReason("no_group")).toBeTruthy();
    expect(replyForImageSkipReason("unresolved_group")).toBeTruthy();
    expect(replyForImageSkipReason("invalid_image")).toBeTruthy();
    expect(replyForImageSkipReason("too_large")).toBeTruthy();
    expect(replyForImageSkipReason("fetch_failed")).toBeTruthy();
  });

  it("画像の容量超過と形式不正は別の案内文を返す", () => {
    expect(replyForImageSkipReason("too_large")).toBe(LINE_IMAGE_TOO_LARGE_MESSAGE);
    expect(replyForImageSkipReason("invalid_image")).toBe(LINE_IMAGE_INVALID_MESSAGE);
  });

  it("未連携案内のアプリ名はSuzumemoにそろえる", () => {
    expect(LINE_UNLINKED_GUIDANCE_MESSAGE).toContain("Suzumemo");
    expect(LINE_UNLINKED_GUIDANCE_MESSAGE).not.toContain("kakeibo");
  });
});

describe("replyForCompletedImageJob", () => {
  it("skippedジョブはskip理由の応答文を返す", () => {
    expect(replyForCompletedImageJob({ status: "skipped", skipReason: "unlinked" })).toBe(
      LINE_UNLINKED_GUIDANCE_MESSAGE,
    );
  });

  it("drafted/failedはレビューURL付きの応答文を返す", () => {
    expect(replyForCompletedImageJob({ status: "drafted", draftId: "d1" })).toContain("http");
    expect(replyForCompletedImageJob({ status: "failed", draftId: "d1" })).toContain("http");
  });

  it("skipReasonなし・未知状態はfetch失敗文へフォールバックする", () => {
    expect(replyForCompletedImageJob({ status: "skipped" })).toBe(
      replyForImageSkipReason("fetch_failed"),
    );
    expect(replyForCompletedImageJob({ status: "pending" })).toBe(
      replyForImageSkipReason("fetch_failed"),
    );
  });

  it("APP_BASE_URL 未設定の Preview 相当でも URL 不要な skipped / pending 応答は失敗しない", () => {
    vi.stubEnv("APP_BASE_URL", "");
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("APP_DISPLAY_ENV", "preview");

    expect(replyForCompletedImageJob({ status: "skipped", skipReason: "unlinked" })).toBe(
      LINE_UNLINKED_GUIDANCE_MESSAGE,
    );
    expect(replyForCompletedImageJob({ status: "pending" })).toBe(
      replyForImageSkipReason("fetch_failed"),
    );
  });
});
