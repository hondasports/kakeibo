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
  return { claim, read };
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
