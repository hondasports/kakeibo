import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LINE_IMAGE_FETCH_FAILED_MESSAGE,
  LINE_IMAGE_INVALID_MESSAGE,
  LINE_IMAGE_TOO_LARGE_MESSAGE,
} from "../lineImage/reply";
import { LINE_NO_GROUP_MESSAGE, LINE_UNRESOLVED_GROUP_MESSAGE } from "../lineSummary/reply";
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
    expect(replyForImageSkipReason("no_group")).toBe(LINE_NO_GROUP_MESSAGE);
    expect(replyForImageSkipReason("unresolved_group")).toBe(LINE_UNRESOLVED_GROUP_MESSAGE);
    expect(replyForImageSkipReason("invalid_image")).toBe(LINE_IMAGE_INVALID_MESSAGE);
    expect(replyForImageSkipReason("too_large")).toBe(LINE_IMAGE_TOO_LARGE_MESSAGE);
    expect(replyForImageSkipReason("fetch_failed")).toBe(LINE_IMAGE_FETCH_FAILED_MESSAGE);
  });

  it("グループ未設定と未選択は利用者の次の操作を案内する", () => {
    expect(replyForImageSkipReason("no_group")).toContain("グループを作成または参加");
    expect(replyForImageSkipReason("unresolved_group")).toContain("グループを選択");
  });

  it("画像の取得失敗は再送を案内する", () => {
    expect(replyForImageSkipReason("fetch_failed")).toContain("送り直し");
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
