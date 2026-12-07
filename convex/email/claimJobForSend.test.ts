// @vitest-environment node
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "../schema";
import { internal } from "../_generated/api";
import { convexTestModules } from "../test.setup";

const RETRY_AT = 360_000;

async function setupRetryingJob() {
  const t = convexTest(schema, convexTestModules);
  const jobId = await t.run((ctx) =>
    ctx.db.insert("transactionalEmailJobs", {
      templateType: "email_delivery_test",
      payloadJson: "{}",
      recipientEmail: "test@example.invalid",
      normalizedRecipientEmail: "test@example.invalid",
      subject: "test",
      provider: "resend",
      status: "retrying",
      attemptCount: 2,
      maxAttempts: 6,
      nextRetryAt: RETRY_AT,
      createdAt: 0,
      updatedAt: 60_000,
    }),
  );
  const claim = (at: number) =>
    t.mutation(internal.email.internal.claimJobForSend, {
      jobId,
      updatedAt: at,
      staleBefore: at - 120_000,
    });
  const read = () => t.run((ctx) => ctx.db.get(jobId));
  const scheduled = () =>
    t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect())
        .filter((row) => row.name.includes("processEmailJob"))
        .map((row) => ({ scheduledTime: row.scheduledTime, args: row.args })),
    );
  return { jobId, claim, read, scheduled };
}

describe("claimJobForSend: 再試行待ちのジョブ", () => {
  it("nextRetryAt より前の起動（送信時に積んだ監視など）では送信権を渡さず、状態も変えない", async () => {
    const { claim, read } = await setupRetryingJob();

    expect(await claim(RETRY_AT - 1)).toBeNull();

    expect(await read()).toMatchObject({
      status: "retrying",
      attemptCount: 2,
      nextRetryAt: RETRY_AT,
      updatedAt: 60_000,
    });
  });

  it("nextRetryAt に達した起動には送信権を渡す", async () => {
    const { claim, read } = await setupRetryingJob();

    expect(await claim(RETRY_AT)).toMatchObject({ status: "processing", updatedAt: RETRY_AT });

    expect(await read()).toMatchObject({ status: "processing", updatedAt: RETRY_AT });
  });
});

async function setupProcessingJob(
  extra: { status?: "processing" | "suppressed"; cancelRequestedAt?: number } = {},
) {
  const t = convexTest(schema, convexTestModules);
  const jobId = await t.run((ctx) =>
    ctx.db.insert("transactionalEmailJobs", {
      templateType: "email_delivery_test",
      payloadJson: "{}",
      recipientEmail: "test@example.invalid",
      normalizedRecipientEmail: "test@example.invalid",
      subject: "test",
      provider: "resend",
      status: extra.status ?? "processing",
      attemptCount: 1,
      maxAttempts: 6,
      ...(extra.cancelRequestedAt === undefined
        ? {}
        : { cancelRequestedAt: extra.cancelRequestedAt }),
      createdAt: 0,
      updatedAt: 60_000,
    }),
  );
  const markRetrying = () =>
    t.mutation(internal.email.internal.updateJobForRetry, {
      jobId,
      status: "retrying",
      attemptCount: 2,
      nextRetryAt: RETRY_AT,
      errorCode: "server_error",
      updatedAt: 60_000,
    });
  const read = () =>
    t.run(async (ctx) => ({
      job: await ctx.db.get(jobId),
      scheduled: (await ctx.db.system.query("_scheduled_functions").collect())
        .filter((row) => row.name.includes("processEmailJob"))
        .map((row) => ({ scheduledTime: row.scheduledTime, args: row.args })),
    }));
  return { jobId, markRetrying, read };
}

describe("updateJobForRetry: 再試行待ちへの更新と次回の起動予約", () => {
  it("retrying へ更新した同じmutationで、nextRetryAt に次回の処理を予約する（予約だけが落ちて取り残されない）", async () => {
    const { jobId, markRetrying, read } = await setupProcessingJob();

    await markRetrying();

    const { job, scheduled } = await read();
    expect(job).toMatchObject({ status: "retrying", attemptCount: 2, nextRetryAt: RETRY_AT });
    expect(scheduled).toEqual([{ scheduledTime: RETRY_AT, args: [{ jobId }] }]);
  });

  it("取り消し済み（cancelRequestedAt）なら suppressed で終え、次回を予約しない", async () => {
    const { markRetrying, read } = await setupProcessingJob({ cancelRequestedAt: 30_000 });

    await markRetrying();

    const { job, scheduled } = await read();
    expect(job).toMatchObject({ status: "suppressed", errorCode: "invitation_revoked" });
    expect(scheduled).toEqual([]);
  });

  it("終了済みのジョブは再試行待ちへ戻さず、次回も予約しない", async () => {
    const { markRetrying, read } = await setupProcessingJob({ status: "suppressed" });

    await markRetrying();

    const { job, scheduled } = await read();
    expect(job).toMatchObject({ status: "suppressed" });
    expect(scheduled).toEqual([]);
  });
});

describe("claimJobForSend: 送信権の取得と監視の予約", () => {
  it("送信権を渡した同じmutationで、リース切れの時刻に監視の起動を予約する（予約だけが落ちて processing が取り残されない）", async () => {
    const { jobId, claim, scheduled } = await setupRetryingJob();

    await claim(RETRY_AT);

    expect(await scheduled()).toEqual([
      { scheduledTime: RETRY_AT + 2 * 60 * 1000, args: [{ jobId }] },
    ]);
  });

  it("送信権を渡さなかったときは監視を予約しない", async () => {
    const { claim, scheduled } = await setupRetryingJob();

    await claim(RETRY_AT - 1);

    expect(await scheduled()).toEqual([]);
  });
});
