import { describe, expect, it, vi } from "vitest";
import type { ProcessLinkedImageDeps } from "./processLinkedImage";
import { buildLinkedImageReply } from "./processLinkedImage";

function createDeps(
  draftStatus: string,
  {
    autoRegistrationScheduled = draftStatus === "ready",
  }: { autoRegistrationScheduled?: boolean } = {},
): ProcessLinkedImageDeps {
  return {
    imageJobs: {
      getImageJob: vi.fn().mockResolvedValue({
        webhookEventId: "event-1",
        userId: "user-1",
        messageId: "message-1",
        status: "pending",
      }),
      markImageJobSkipped: vi.fn().mockResolvedValue(undefined),
      markImageJobDrafted: vi.fn().mockResolvedValue({ autoRegistrationScheduled }),
      markImageJobFailed: vi.fn().mockResolvedValue(undefined),
    },
    imageContext: {
      loadImageProcessingContext: vi.fn().mockResolvedValue({
        hasUniqueActiveLink: true,
        hasConsent: true,
        groupStatus: "resolved",
        groupId: "group-1",
        categories: [],
      }),
    },
    drafts: {
      createDraftFromImage: vi.fn().mockResolvedValue({
        status: draftStatus,
        draftId: "draft-1",
      }),
    },
    contentReader: {
      getMessageContent: vi.fn().mockResolvedValue({
        bytes: new Uint8Array([1]),
        contentType: "image/jpeg",
      }),
    },
    replySender: { sendTextReply: vi.fn().mockResolvedValue(undefined) },
    actionScheduler: {
      scheduleUnlinkedGuideRetry: vi.fn().mockResolvedValue(undefined),
      scheduleSummaryReplyRetry: vi.fn().mockResolvedValue(undefined),
      scheduleProcessLinkedImageRetry: vi.fn().mockResolvedValue(undefined),
    },
    analysisQuota: {
      consumeAnalysisQuota: vi.fn().mockResolvedValue({ outcome: "consumed" }),
    },
  };
}

const args = {
  replyToken: "reply-token",
  userId: "user-1",
  webhookEventId: "event-1",
  messageId: "message-1",
};

describe("LINE画像下書き作成後の返信", () => {
  it("ready 下書きでは自動登録の予約を確定済みの結果として扱わない", async () => {
    const deps = createDeps("ready");

    const reply = await buildLinkedImageReply(deps, args);

    expect(deps.imageJobs.markImageJobDrafted).toHaveBeenCalledWith("event-1", "draft-1");
    expect(reply).toContain("自動登録します");
    expect(reply).toContain("登録結果はWebで確認できます");
    expect(reply).not.toContain("登録しました");
    expect(reply).not.toContain("自動登録できませんでした");
  });

  it("確認が必要な下書きでは確認導線を返す", async () => {
    const deps = createDeps("needs_review");

    const reply = await buildLinkedImageReply(deps, args);

    expect(deps.imageJobs.markImageJobDrafted).toHaveBeenCalledWith("event-1", "draft-1");
    expect(reply).toContain("確認が必要な項目");
    expect(reply).not.toContain("自動登録します");
  });

  it("ready でも自動登録を予約できなかったときは確認要否を断定せず受付済みを返す", async () => {
    const deps = createDeps("ready", { autoRegistrationScheduled: false });

    const reply = await buildLinkedImageReply(deps, args);

    expect(reply).toContain("受け付けました");
    expect(reply).not.toContain("確認が必要な項目");
  });
});
