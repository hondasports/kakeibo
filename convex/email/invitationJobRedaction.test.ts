// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import { convexTestModules } from "../test.setup";

const invitationUrl = "https://clerk.example/v1/tickets/accept?ticket=secret-ticket";

async function enqueueInvitation(t: ReturnType<typeof convexTest>) {
  return await t.mutation(internal.email.jobs.enqueueTransactionalEmailJob, {
    templateType: "service_invitation",
    payloadJson: JSON.stringify({ invitationUrl, expiresInDays: 7 }),
    recipientEmail: "invitee@example.test",
  });
}

describe("招待メールの送信ジョブ（DB）", () => {
  it("作成直後（queued）と再試行待ちの間は、再送のためpayloadJsonにURLが残る", async () => {
    const t = convexTest(schema, convexTestModules);
    const jobId = await enqueueInvitation(t);
    await t.mutation(internal.email.internal.updateJobForRetry, {
      jobId,
      status: "retrying",
      attemptCount: 1,
      nextRetryAt: 10,
      errorCode: "server_error",
      updatedAt: 5,
    });

    const job = await t.run((ctx) => ctx.db.get(jobId));
    expect(job?.status).toBe("retrying");
    expect(job?.payloadJson).toContain("secret-ticket");
  });

  it("sent になると html / text が無く、payloadJsonにURLが含まれない", async () => {
    const t = convexTest(schema, convexTestModules);
    const jobId = await enqueueInvitation(t);
    await t.mutation(internal.email.internal.updateJobForSend, {
      jobId,
      providerMessageId: "msg-1",
      status: "sent",
      payloadJson: JSON.stringify({ expiresInDays: 7 }),
      updatedAt: 10,
    });

    const job = await t.run((ctx) => ctx.db.get(jobId));
    expect(job).toMatchObject({ status: "sent", providerMessageId: "msg-1" });
    expect(job?.html).toBeUndefined();
    expect(job?.text).toBeUndefined();
    expect(JSON.stringify(job)).not.toContain("secret-ticket");
  });

  it("failed になるとpayloadJsonにURLが含まれない", async () => {
    const t = convexTest(schema, convexTestModules);
    const jobId = await enqueueInvitation(t);
    await t.mutation(internal.email.internal.updateJobForFailure, {
      jobId,
      status: "failed",
      errorCode: "invalid_request",
      payloadJson: JSON.stringify({ expiresInDays: 7 }),
      updatedAt: 10,
    });

    const job = await t.run((ctx) => ctx.db.get(jobId));
    expect(job?.status).toBe("failed");
    expect(JSON.stringify(job)).not.toContain("secret-ticket");
  });

  it("payloadJsonを渡さない既存の終了処理は、payloadJsonを変えない", async () => {
    const t = convexTest(schema, convexTestModules);
    const jobId = await enqueueInvitation(t);
    await t.mutation(internal.email.internal.updateJobForFailure, {
      jobId,
      status: "failed",
      updatedAt: 10,
    });

    const job = await t.run((ctx) => ctx.db.get(jobId));
    expect(job?.payloadJson).toContain("secret-ticket");
  });

  describe("終了済みのジョブを、遅れて来た更新で戻さない", () => {
    async function suppressed(t: ReturnType<typeof convexTest>) {
      const jobId = await enqueueInvitation(t);
      await t.run((ctx) =>
        ctx.db.patch(jobId, {
          status: "suppressed",
          errorCode: "invitation_revoked",
          payloadJson: JSON.stringify({ expiresInDays: 7 }),
        }),
      );
      return jobId;
    }

    it("suppressed のジョブへの markJobRetrying は、状態を変えない", async () => {
      const t = convexTest(schema, convexTestModules);
      const jobId = await suppressed(t);
      await t.mutation(internal.email.internal.updateJobForRetry, {
        jobId,
        status: "retrying",
        attemptCount: 1,
        nextRetryAt: 10,
        errorCode: "server_error",
        updatedAt: 5,
      });
      const job = await t.run((ctx) => ctx.db.get(jobId));
      expect(job).toMatchObject({
        status: "suppressed",
        errorCode: "invitation_revoked",
        attemptCount: 0,
      });
      expect(job?.nextRetryAt).toBeUndefined();
    });

    it("suppressed のジョブへの markJobTerminal は、状態・理由を変えず、URLだけ消す", async () => {
      const t = convexTest(schema, convexTestModules);
      const jobId = await enqueueInvitation(t);
      await t.run((ctx) =>
        ctx.db.patch(jobId, { status: "suppressed", errorCode: "invitation_revoked" }),
      );
      await t.mutation(internal.email.internal.updateJobForFailure, {
        jobId,
        status: "failed",
        errorCode: "invalid_request",
        payloadJson: JSON.stringify({ expiresInDays: 7 }),
        updatedAt: 10,
      });
      const job = await t.run((ctx) => ctx.db.get(jobId));
      expect(job).toMatchObject({ status: "suppressed", errorCode: "invitation_revoked" });
      expect(JSON.stringify(job)).not.toContain("secret-ticket");
    });

    it("送信中に終了させられたジョブへの markJobSent は、状態を戻さず、message IDだけ記録する", async () => {
      const t = convexTest(schema, convexTestModules);
      const jobId = await suppressed(t);
      await t.mutation(internal.email.internal.updateJobForSend, {
        jobId,
        providerMessageId: "msg-late",
        status: "sent",
        payloadJson: JSON.stringify({ expiresInDays: 7 }),
        updatedAt: 10,
      });
      const job = await t.run((ctx) => ctx.db.get(jobId));
      expect(job).toMatchObject({
        status: "suppressed",
        errorCode: "invitation_revoked",
        providerMessageId: "msg-late",
      });
    });

    it("終了していないジョブ（招待以外を含む）は、従来どおり状態を更新できる", async () => {
      const t = convexTest(schema, convexTestModules);
      const jobId = await t.mutation(internal.email.jobs.enqueueTransactionalEmailJob, {
        templateType: "email_delivery_test",
        payloadJson: JSON.stringify({ to: "a@example.test" }),
        recipientEmail: "a@example.test",
      });
      await t.mutation(internal.email.internal.updateJobForRetry, {
        jobId,
        status: "retrying",
        attemptCount: 1,
        nextRetryAt: 10,
        errorCode: "server_error",
        updatedAt: 5,
      });
      expect((await t.run((ctx) => ctx.db.get(jobId)))?.status).toBe("retrying");
      await t.mutation(internal.email.internal.updateJobForSend, {
        jobId,
        providerMessageId: "msg-1",
        status: "sent",
        html: "<p>x</p>",
        text: "x",
        updatedAt: 10,
      });
      expect(await t.run((ctx) => ctx.db.get(jobId))).toMatchObject({
        status: "sent",
        html: "<p>x</p>",
        providerMessageId: "msg-1",
      });
    });
  });
});
