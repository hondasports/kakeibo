import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailJobActionRunner } from "../../domain/email/runner";
import { EmailProviderError } from "../../email/model";
import { processEmailJob } from "./processJob";

beforeEach(() => {
  vi.stubEnv("APP_BASE_URL", "https://suzumemo.test");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function createDeps({
  job,
  suppression = null,
  deliveryDecision = { enabled: true },
  deliveryDecisionError,
  sendResult = { ok: true as const, providerMessageId: "msg-1" },
  now = () => 5000,
}: {
  job: Record<string, unknown> | null;
  suppression?: Record<string, unknown> | null;
  deliveryDecision?: { enabled: boolean; reason?: string };
  deliveryDecisionError?: Error;
  sendResult?: { ok: true; providerMessageId: string } | { ok: false; error: EmailProviderError };
  now?: () => number;
}) {
  const runner: EmailJobActionRunner = {
    getJob: vi.fn().mockResolvedValue(job),
    findSuppression: vi.fn().mockResolvedValue(suppression),
    getNotificationDeliveryDecision: deliveryDecisionError
      ? vi.fn().mockRejectedValue(deliveryDecisionError)
      : vi.fn().mockResolvedValue(deliveryDecision),
    claimJobForSend: vi
      .fn()
      .mockImplementation(async () => (job === null ? null : { ...job, status: "processing" })),
    markJobSent: vi.fn().mockResolvedValue(undefined),
    markJobRetrying: vi.fn().mockResolvedValue(undefined),
    markJobTerminal: vi.fn().mockResolvedValue(undefined),
  };
  const sender = { send: vi.fn().mockResolvedValue(sendResult) };
  const scheduler = {
    scheduleProcessJob: vi.fn().mockResolvedValue(undefined),
    scheduleCleanup: vi.fn().mockResolvedValue(undefined),
  };
  return { runner, sender, scheduler, now };
}

const queuedJob = {
  id: "job-1",
  status: "queued",
  normalizedRecipientEmail: "test@example.com",
  recipientEmail: "test@example.com",
  templateType: "email_delivery_test",
  payloadJson: JSON.stringify({ to: "test@example.com" }),
  attemptCount: 0,
};

describe("processEmailJob", () => {
  it("marks the job sent after a successful send", async () => {
    const deps = createDeps({ job: queuedJob });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.sender.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: "test@example.com", idempotencyKey: "job-1" }),
    );
    expect(deps.runner.markJobSent).toHaveBeenCalledWith(
      expect.objectContaining({
        jobId: "job-1",
        status: "sent",
        providerMessageId: "msg-1",
        updatedAt: 5000,
      }),
    );
  });

  it("送信の成功まで、actionから監視の起動を別に予約しない（送信権の取得と同じmutationで予約する）", async () => {
    const deps = createDeps({ job: queuedJob });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.sender.send).toHaveBeenCalledOnce();
    expect(deps.scheduler.scheduleProcessJob).not.toHaveBeenCalled();
  });

  it("送信権を取る時点でジョブが終了させられていたら（取り消しなど）、送らず状態も書き換えない", async () => {
    const deps = createDeps({ job: queuedJob });
    vi.mocked(deps.runner.claimJobForSend).mockResolvedValue(null);

    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.sender.send).not.toHaveBeenCalled();
    expect(deps.runner.markJobSent).not.toHaveBeenCalled();
    expect(deps.runner.markJobRetrying).not.toHaveBeenCalled();
    expect(deps.runner.markJobTerminal).not.toHaveBeenCalled();
  });

  it("新しいprocessingのジョブは別処理が送信中なので何もしない", async () => {
    const deps = createDeps({ job: { ...queuedJob, status: "processing", updatedAt: 5000 } });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.runner.findSuppression).not.toHaveBeenCalled();
    expect(deps.runner.claimJobForSend).not.toHaveBeenCalled();
    expect(deps.sender.send).not.toHaveBeenCalled();
  });

  it("cancelRequestedAt付きでもリース期間内のprocessingジョブは送信中なので横取りしない", async () => {
    const deps = createDeps({
      job: {
        ...queuedJob,
        templateType: "group_invitation",
        payloadJson: JSON.stringify({ groupName: "佐藤家", expiresInDays: 7 }),
        status: "processing",
        cancelRequestedAt: 199000,
        updatedAt: 199000,
      },
      now: () => 200000,
    });

    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.runner.markJobTerminal).not.toHaveBeenCalled();
    expect(deps.runner.claimJobForSend).not.toHaveBeenCalled();
    expect(deps.sender.send).not.toHaveBeenCalled();
  });

  it("cancelRequestedAt付きの古いprocessing招待ジョブはテンプレートを組み立てずsuppressedで終える", async () => {
    const payload = {
      groupName: "佐藤家",
      inviterName: "佐藤太郎",
      expiresInDays: 7,
    };
    const deps = createDeps({
      job: {
        ...queuedJob,
        templateType: "group_invitation",
        payloadJson: JSON.stringify(payload),
        status: "processing",
        cancelRequestedAt: 1000,
        updatedAt: 1000,
      },
      now: () => 200000,
    });

    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.sender.send).not.toHaveBeenCalled();
    expect(deps.runner.claimJobForSend).not.toHaveBeenCalled();
    expect(deps.runner.markJobTerminal).toHaveBeenCalledWith(
      expect.objectContaining({
        jobId: "job-1",
        status: "suppressed",
        errorCode: "invitation_revoked",
      }),
    );
    const terminal = vi.mocked(deps.runner.markJobTerminal).mock.calls[0]?.[0];
    expect(JSON.parse(terminal?.payloadJson ?? "")).toEqual(payload);
  });

  it("returns early for terminal jobs without sending", async () => {
    const deps = createDeps({ job: { ...queuedJob, status: "failed" } });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.sender.send).not.toHaveBeenCalled();
    expect(deps.runner.markJobTerminal).not.toHaveBeenCalled();
  });

  it("marks suppressed when the recipient is suppressed", async () => {
    const deps = createDeps({ job: queuedJob, suppression: { id: "sup-1" } });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.runner.markJobTerminal).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: "job-1", status: "suppressed" }),
    );
    expect(deps.sender.send).not.toHaveBeenCalled();
  });

  it("suppresses the job without sending when policy disables it", async () => {
    const deps = createDeps({
      job: queuedJob,
      deliveryDecision: { enabled: false, reason: "globally_disabled" },
    });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.sender.send).not.toHaveBeenCalled();
    expect(deps.runner.markJobTerminal).toHaveBeenCalledWith(
      expect.objectContaining({
        jobId: "job-1",
        status: "suppressed",
        errorCode: "notification_disabled",
        errorMessage: "globally_disabled",
      }),
    );
    expect(deps.runner.markJobSent).not.toHaveBeenCalled();
    expect(deps.runner.markJobRetrying).not.toHaveBeenCalled();
  });

  it("checks the latest policy on every attempt including retries", async () => {
    const deps = createDeps({
      job: { ...queuedJob, status: "retrying", attemptCount: 1, nextRetryAt: 4000 },
      deliveryDecision: { enabled: false, reason: "user_opted_out" },
    });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.runner.getNotificationDeliveryDecision).toHaveBeenCalledWith({
      type: "email_delivery_test",
      channel: "email",
    });
    expect(deps.sender.send).not.toHaveBeenCalled();
    expect(deps.runner.markJobTerminal).toHaveBeenCalledWith(
      expect.objectContaining({ status: "suppressed", errorCode: "notification_disabled" }),
    );
  });

  it("passes recipientUserId to the policy check when present", async () => {
    const deps = createDeps({
      job: {
        ...queuedJob,
        templateType: "ai_review_required",
        payloadJson: JSON.stringify({ pendingCount: 3 }),
        recipientUserId: "user-1",
      },
    });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.runner.getNotificationDeliveryDecision).toHaveBeenCalledWith({
      type: "ai_review_required",
      channel: "email",
      userId: "user-1",
    });
    expect(deps.sender.send).toHaveBeenCalled();
  });

  it("marks retrying and reschedules without sending when the policy check is temporarily unavailable", async () => {
    const deps = createDeps({
      job: queuedJob,
      deliveryDecisionError: new Error("temporary query failure"),
    });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.sender.send).not.toHaveBeenCalled();
    expect(deps.runner.markJobRetrying).toHaveBeenCalledWith({
      jobId: "job-1",
      status: "retrying",
      attemptCount: 1,
      nextRetryAt: 5000 + 60 * 1000,
      errorMessage: "Notification delivery decision unavailable",
      errorCode: "notification_decision_unavailable",
      updatedAt: 5000,
    });
    // 次回の起動は retrying への更新と同じmutationで予約する（convex/email/claimJobForSend.test.ts）。
    expect(deps.scheduler.scheduleProcessJob).not.toHaveBeenCalled();
    expect(deps.runner.markJobTerminal).not.toHaveBeenCalled();
  });

  it("fails without sending when the policy check is unavailable at the attempt limit", async () => {
    const deps = createDeps({
      job: { ...queuedJob, status: "retrying", attemptCount: 5 },
      deliveryDecisionError: new Error("temporary query failure"),
    });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.sender.send).not.toHaveBeenCalled();
    expect(deps.runner.markJobTerminal).toHaveBeenCalledWith({
      jobId: "job-1",
      status: "failed",
      errorMessage: "Notification delivery decision unavailable",
      errorCode: "notification_decision_unavailable",
      updatedAt: 5000,
    });
    expect(deps.scheduler.scheduleProcessJob).not.toHaveBeenCalled();
  });

  it("fails the job on invalid payload JSON", async () => {
    const deps = createDeps({ job: { ...queuedJob, payloadJson: "not-json" } });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.runner.markJobTerminal).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "failed",
        errorMessage: "Invalid payload JSON",
        errorCode: "invalid_request",
      }),
    );
  });

  it("schedules a retry for retryable send failures", async () => {
    const deps = createDeps({
      job: queuedJob,
      sendResult: {
        ok: false,
        error: new EmailProviderError("server_error", "boom", true, "resend"),
      },
    });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.runner.markJobRetrying).toHaveBeenCalledWith(
      expect.objectContaining({
        jobId: "job-1",
        status: "retrying",
        attemptCount: 1,
        nextRetryAt: 5000 + 60 * 1000,
        errorCode: "server_error",
      }),
    );
    // 監視は送信権の取得と、次回の起動は retrying への更新と、それぞれ同じmutationで予約する。
    expect(deps.scheduler.scheduleProcessJob).not.toHaveBeenCalled();
  });

  it("再試行待ちのジョブは、nextRetryAt より前に起動されたら（送信時の監視など）判定も送信もしない", async () => {
    const deps = createDeps({
      job: { ...queuedJob, status: "retrying", attemptCount: 2, nextRetryAt: 360_000 },
      now: () => 180_000,
    });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.runner.findSuppression).not.toHaveBeenCalled();
    expect(deps.runner.getNotificationDeliveryDecision).not.toHaveBeenCalled();
    expect(deps.runner.claimJobForSend).not.toHaveBeenCalled();
    expect(deps.sender.send).not.toHaveBeenCalled();
    expect(deps.runner.markJobRetrying).not.toHaveBeenCalled();
    expect(deps.runner.markJobTerminal).not.toHaveBeenCalled();
  });

  it("再試行待ちのジョブは、nextRetryAt に達した起動で送信する", async () => {
    const deps = createDeps({
      job: { ...queuedJob, status: "retrying", attemptCount: 2, nextRetryAt: 360_000 },
      now: () => 360_000,
    });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.runner.claimJobForSend).toHaveBeenCalledOnce();
    expect(deps.sender.send).toHaveBeenCalledOnce();
  });

  it("fails non-retryable send failures without rescheduling", async () => {
    const deps = createDeps({
      job: queuedJob,
      sendResult: {
        ok: false,
        error: new EmailProviderError("invalid_request", "bad", false, "resend"),
      },
    });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.runner.markJobTerminal).toHaveBeenCalledWith(
      expect.objectContaining({ status: "failed", errorCode: "invalid_request" }),
    );
    expect(deps.scheduler.scheduleProcessJob).not.toHaveBeenCalledWith(60 * 1000, "job-1");
  });
});

describe("processEmailJob: 招待メールの本文とURLの消去", () => {
  const invitationUrl = "https://clerk.example/v1/tickets/accept?ticket=secret-ticket";
  const invitationJob = {
    ...queuedJob,
    templateType: "service_invitation",
    payloadJson: JSON.stringify({ invitationUrl, expiresInDays: 7 }),
  };

  it("送信成功で html / text を保存せず、payloadJson から招待URLを消す", async () => {
    const deps = createDeps({ job: invitationJob });
    await processEmailJob(deps, { jobId: "job-1" });

    expect(deps.sender.send).toHaveBeenCalledWith(
      expect.objectContaining({ html: expect.stringContaining("secret-ticket") }),
    );
    const sent = vi.mocked(deps.runner.markJobSent).mock.calls[0]?.[0];
    expect(sent).toMatchObject({ jobId: "job-1", status: "sent", providerMessageId: "msg-1" });
    expect(sent).not.toHaveProperty("html");
    expect(sent).not.toHaveProperty("text");
    expect(JSON.parse(sent?.payloadJson ?? "")).toEqual({ expiresInDays: 7 });
    expect(JSON.stringify(sent)).not.toContain("secret-ticket");
  });

  it("再試行できない送信失敗（終了）で payloadJson から招待URLを消す", async () => {
    const deps = createDeps({
      job: invitationJob,
      sendResult: {
        ok: false,
        error: new EmailProviderError("invalid_request", "bad", false, "resend"),
      },
    });
    await processEmailJob(deps, { jobId: "job-1" });

    const terminal = vi.mocked(deps.runner.markJobTerminal).mock.calls[0]?.[0];
    expect(terminal).toMatchObject({ status: "failed" });
    expect(JSON.stringify(terminal)).not.toContain("secret-ticket");
    expect(JSON.parse(terminal?.payloadJson ?? "")).toEqual({ expiresInDays: 7 });
  });

  it("再試行待ちの間はURLを残す（payloadJsonを書き換えない）", async () => {
    const deps = createDeps({
      job: invitationJob,
      sendResult: {
        ok: false,
        error: new EmailProviderError("server_error", "boom", true, "resend"),
      },
    });
    await processEmailJob(deps, { jobId: "job-1" });

    const retrying = vi.mocked(deps.runner.markJobRetrying).mock.calls[0]?.[0];
    expect(retrying).toMatchObject({ status: "retrying" });
    expect(retrying).not.toHaveProperty("payloadJson");
    expect(deps.runner.markJobTerminal).not.toHaveBeenCalled();
  });

  it.each([
    ["suppression済みの宛先", { suppression: { id: "sup-1" } }],
    ["通知設定で無効", { deliveryDecision: { enabled: false, reason: "globally_disabled" } }],
  ] as const)("%sで終了するときも招待URLを消す", async (_name, overrides) => {
    const deps = createDeps({ job: invitationJob, ...overrides });
    await processEmailJob(deps, { jobId: "job-1" });

    const terminal = vi.mocked(deps.runner.markJobTerminal).mock.calls[0]?.[0];
    expect(terminal).toMatchObject({ status: "suppressed" });
    expect(JSON.parse(terminal?.payloadJson ?? "")).toEqual({ expiresInDays: 7 });
  });

  it("通知可否の判定が上限まで失敗して終了するときも招待URLを消す", async () => {
    const deps = createDeps({
      job: { ...invitationJob, attemptCount: 5 },
      deliveryDecisionError: new Error("unavailable"),
    });
    await processEmailJob(deps, { jobId: "job-1" });

    const terminal = vi.mocked(deps.runner.markJobTerminal).mock.calls[0]?.[0];
    expect(terminal).toMatchObject({ status: "failed" });
    expect(JSON.parse(terminal?.payloadJson ?? "")).toEqual({ expiresInDays: 7 });
  });

  it("group_invitation も送信成功時に本文を保存せず招待URLを消す", async () => {
    const deps = createDeps({
      job: {
        ...invitationJob,
        templateType: "group_invitation",
        payloadJson: JSON.stringify({
          invitationUrl,
          groupName: "佐藤家",
          inviterName: "佐藤太郎",
          expiresInDays: 7,
        }),
      },
    });
    await processEmailJob(deps, { jobId: "job-1" });

    const sent = vi.mocked(deps.runner.markJobSent).mock.calls[0]?.[0];
    expect(sent).not.toHaveProperty("html");
    expect(sent).not.toHaveProperty("text");
    expect(JSON.parse(sent?.payloadJson ?? "")).toEqual({
      groupName: "佐藤家",
      inviterName: "佐藤太郎",
      expiresInDays: 7,
    });
    expect(JSON.stringify(sent)).not.toContain("secret-ticket");
  });

  it("group_invitation も終了失敗時に本文を保存せず招待URLを消す", async () => {
    const deps = createDeps({
      job: {
        ...invitationJob,
        templateType: "group_invitation",
        payloadJson: JSON.stringify({
          invitationUrl,
          groupName: "佐藤家",
          inviterName: "佐藤太郎",
          expiresInDays: 7,
        }),
      },
      sendResult: {
        ok: false,
        error: new EmailProviderError("invalid_request", "bad", false, "resend"),
      },
    });
    await processEmailJob(deps, { jobId: "job-1" });

    const terminal = vi.mocked(deps.runner.markJobTerminal).mock.calls[0]?.[0];
    expect(terminal).toMatchObject({ status: "failed" });
    expect(terminal).not.toHaveProperty("html");
    expect(terminal).not.toHaveProperty("text");
    expect(JSON.parse(terminal?.payloadJson ?? "")).toEqual({
      groupName: "佐藤家",
      inviterName: "佐藤太郎",
      expiresInDays: 7,
    });
    expect(JSON.stringify(terminal)).not.toContain("secret-ticket");
  });

  it("招待メール以外は従来どおり html / text を保存し、payloadJson を書き換えない", async () => {
    const deps = createDeps({ job: queuedJob });
    await processEmailJob(deps, { jobId: "job-1" });

    const sent = vi.mocked(deps.runner.markJobSent).mock.calls[0]?.[0];
    expect(sent?.html).toContain("test@example.com");
    expect(sent?.text).toContain("test@example.com");
    expect(sent).not.toHaveProperty("payloadJson");
  });
});
