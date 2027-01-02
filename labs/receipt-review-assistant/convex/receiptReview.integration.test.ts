/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import agentTest from "@convex-dev/agent/test";
import { components } from "./_generated/api";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.integration.test.ts"]);

function createTestClient() {
  const t = convexTest(schema, modules);
  agentTest.register(t);
  return t;
}

async function createCapability(t: ReturnType<typeof createTestClient>) {
  return await t.mutation(api.receiptReview.createLocalCapability, {});
}

async function createReviewSession(
  t: ReturnType<typeof createTestClient>,
  capability: string,
  fixtureId: "ready" | "categoryReview" = "ready",
) {
  return await t.mutation(api.receiptReview.createSession, {
    capability,
    fixtureId,
  });
}

describe("Lab receipt review server boundary", () => {
  beforeEach(() => {
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_ENABLED", "true");
    vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:3220");
  });

  test("rejects disabled and non-loopback deployments before issuing capabilities", async () => {
    const t = createTestClient();
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_ENABLED", "false");
    await expect(t.mutation(api.receiptReview.createLocalCapability, {})).rejects.toThrow();
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_ENABLED", "true");
    vi.stubEnv("CONVEX_CLOUD_URL", "https://example.convex.cloud");
    await expect(t.mutation(api.receiptReview.createLocalCapability, {})).rejects.toThrow();
  });

  test("binds session reads to the synthetic member capability", async () => {
    const t = createTestClient();
    const first = await createCapability(t);
    const second = await createCapability(t);
    const session = await createReviewSession(t, first.capability);
    const own = await t.query(api.receiptReview.getSession, {
      capability: first.capability,
      sessionId: session.sessionId,
    });
    expect(own?.session.revision).toBe(0);
    expect(own?.session.threadId).toEqual(expect.any(String));
    const thread = await t.query(components.agent.threads.getThread, {
      threadId: own!.session.threadId!,
    });
    expect(thread).toBeTruthy();
    await expect(
      t.query(api.receiptReview.getSession, {
        capability: second.capability,
        sessionId: session.sessionId,
      }),
    ).rejects.toThrow();
    await expect(
      t.query(api.receiptReview.getSession, {
        capability: "f".repeat(64),
        sessionId: session.sessionId,
      }),
    ).rejects.toThrow();
  });

  test("applies a manual batch atomically and rejects a stale revision", async () => {
    const t = createTestClient();
    const { capability } = await createCapability(t);
    const session = await createReviewSession(t, capability);
    const applied = await t.mutation(api.receiptReview.commitManualChange, {
      capability,
      sessionId: session.sessionId,
      operationId: "manual-1",
      expectedRevision: 0,
      commands: [
        {
          type: "set_item",
          itemId: "item-milk",
          field: "itemName",
          value: "低脂牛乳",
        },
      ],
    });
    expect(applied).toMatchObject({
      ok: true,
      revision: 1,
      alreadyApplied: false,
    });

    const stale = await t.mutation(api.receiptReview.commitManualChange, {
      capability,
      sessionId: session.sessionId,
      operationId: "manual-stale",
      expectedRevision: 0,
      commands: [{ type: "set_header", field: "shopName", value: "架空店" }],
    });
    expect(stale).toEqual({ ok: false, error: "revision_conflict" });
    const current = await t.query(api.receiptReview.getSession, {
      capability,
      sessionId: session.sessionId,
    });
    expect(current?.draft.items[0]?.itemName).toBe("低脂牛乳");
    expect(current?.draft.shopName).toBe("架空ストア");
  });

  test("deduplicates operation IDs and rejects out-of-whitelist command payloads without writes", async () => {
    const t = createTestClient();
    const { capability } = await createCapability(t);
    const session = await createReviewSession(t, capability);
    const command = {
      type: "set_item",
      itemId: "item-milk",
      field: "itemName",
      value: "牛乳A",
    };
    const first = await t.mutation(api.receiptReview.commitManualChange, {
      capability,
      sessionId: session.sessionId,
      operationId: "same-operation",
      expectedRevision: 0,
      commands: [command],
    });
    const duplicate = await t.mutation(api.receiptReview.commitManualChange, {
      capability,
      sessionId: session.sessionId,
      operationId: "same-operation",
      expectedRevision: 0,
      commands: [command],
    });
    expect(first).toMatchObject({
      ok: true,
      revision: 1,
      alreadyApplied: false,
    });
    expect(duplicate).toMatchObject({
      ok: true,
      revision: 1,
      alreadyApplied: true,
    });
    const invalid = await t.mutation(api.receiptReview.commitManualChange, {
      capability,
      sessionId: session.sessionId,
      operationId: "invalid-operation",
      expectedRevision: 1,
      commands: [
        {
          type: "set_item",
          itemId: "item-milk",
          field: "memo",
          value: "x".repeat(301),
        },
      ],
    });
    expect(invalid).toEqual({ ok: false, error: "invalid_command" });
    const current = await t.query(api.receiptReview.getSession, {
      capability,
      sessionId: session.sessionId,
    });
    expect(current?.session.revision).toBe(1);
    expect(current?.recentEvents).toHaveLength(1);
  });

  test("applies an owned assistant proposal and undoes only its unchanged fields", async () => {
    const t = createTestClient();
    const { capability } = await createCapability(t);
    const session = await createReviewSession(t, capability, "categoryReview");
    const reservation = await t.mutation(internal.receiptReview.reserveGeneration, {
      capability,
      sessionId: session.sessionId,
      requestId: "assistant-request-1",
      kind: "message",
      expectedRevision: 0,
    });
    expect(reservation.accepted).toBe(true);
    const proposal = await t.mutation(internal.receiptReview.saveProposal, {
      capability,
      sessionId: session.sessionId,
      requestId: "assistant-request-1",
      expectedRevision: 0,
      commands: [
        {
          type: "set_item",
          itemId: "detergent-02",
          field: "categoryId",
          value: "household",
        },
      ],
    });
    expect(proposal.saved).toBe(true);
    const applied = await t.mutation(api.receiptReview.applyProposal, {
      capability,
      sessionId: session.sessionId,
      proposalId: proposal.proposalId!,
      operationId: "assistant-operation-1",
      expectedRevision: 0,
    });
    expect(applied).toMatchObject({ ok: true, revision: 1 });

    const manual = await t.mutation(api.receiptReview.commitManualChange, {
      capability,
      sessionId: session.sessionId,
      operationId: "manual-after-ai",
      expectedRevision: 1,
      commands: [
        {
          type: "set_item",
          itemId: "milk-01",
          field: "memo",
          value: "朝ごはん",
        },
      ],
    });
    expect(manual).toMatchObject({ ok: true, revision: 2 });
    const undone = await t.mutation(api.receiptReview.undoAssistantChange, {
      capability,
      sessionId: session.sessionId,
      operationId: "undo-assistant-operation-1",
      expectedRevision: 2,
      eventRevision: 1,
    });
    expect(undone).toMatchObject({ ok: true, revision: 3 });
    const current = await t.query(api.receiptReview.getSession, {
      capability,
      sessionId: session.sessionId,
    });
    expect(
      current?.draft.items.find((item) => item.id === "detergent-02")?.categoryId,
    ).toBeUndefined();
    expect(current?.draft.items.find((item) => item.id === "milk-01")?.memo).toBe("朝ごはん");
  });

  test("keeps a finished proposal reviewable but rejects it after a newer request", async () => {
    const t = createTestClient();
    const { capability } = await createCapability(t);
    const session = await createReviewSession(t, capability, "categoryReview");
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    await t.mutation(internal.receiptReview.reserveGeneration, {
      capability,
      sessionId: session.sessionId,
      requestId: "proposal-request-1",
      kind: "message",
      expectedRevision: 0,
    });
    const saved = await t.mutation(internal.receiptReview.saveProposal, {
      capability,
      sessionId: session.sessionId,
      requestId: "proposal-request-1",
      expectedRevision: 0,
      commands: [
        {
          type: "set_item",
          itemId: "detergent-02",
          field: "categoryId",
          value: "household",
        },
      ],
    });
    await t.mutation(internal.receiptReview.finishGeneration, {
      capability,
      sessionId: session.sessionId,
      requestId: "proposal-request-1",
      outcome: "completed",
    });
    const visible = await t.query(api.receiptReview.getSession, {
      capability,
      sessionId: session.sessionId,
    });
    expect(visible?.pendingProposal?._id).toBe(saved.proposalId);

    now += 1_001;
    const nextReservation = await t.mutation(internal.receiptReview.reserveGeneration, {
      capability,
      sessionId: session.sessionId,
      requestId: "proposal-request-2",
      kind: "continue",
      expectedRevision: 0,
    });
    expect(nextReservation.accepted).toBe(true);
    const stale = await t.mutation(api.receiptReview.applyProposal, {
      capability,
      sessionId: session.sessionId,
      proposalId: saved.proposalId!,
      operationId: "stale-proposal-apply",
      expectedRevision: 0,
    });
    expect(stale).toEqual({ ok: false, error: "stale_proposal" });
    const current = await t.query(api.receiptReview.getSession, {
      capability,
      sessionId: session.sessionId,
    });
    expect(
      current?.draft.items.find((item) => item.id === "detergent-02")?.categoryId,
    ).toBeUndefined();
  });

  test("limits generation requests atomically per synthetic member", async () => {
    const t = createTestClient();
    const { capability } = await createCapability(t);
    const session = await createReviewSession(t, capability, "categoryReview");
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    let last;
    for (let index = 0; index < 24; index += 1) {
      now += 1_001;
      last = await t.mutation(internal.receiptReview.reserveGeneration, {
        capability,
        sessionId: session.sessionId,
        requestId: `turn-${index}`,
        kind: "continue",
        expectedRevision: 0,
      });
      expect(last.accepted).toBe(true);
    }
    now += 1_001;
    const limited = await t.mutation(internal.receiptReview.reserveGeneration, {
      capability,
      sessionId: session.sessionId,
      requestId: "turn-over-limit",
      kind: "continue",
      expectedRevision: 0,
    });
    expect(limited).toMatchObject({ accepted: false, reason: "rate_limited" });
  });

  test("checks the latest revision at registration and stores one isolated snapshot", async () => {
    const t = createTestClient();
    const { capability } = await createCapability(t);
    const session = await createReviewSession(t, capability);
    const stale = await t.mutation(api.receiptReview.confirmRegistration, {
      capability,
      sessionId: session.sessionId,
      operationId: "registration-stale",
      expectedRevision: 2,
    });
    expect(stale).toEqual({ ok: false, error: "revision_conflict" });
    const registered = await t.mutation(api.receiptReview.confirmRegistration, {
      capability,
      sessionId: session.sessionId,
      operationId: "registration-once",
      expectedRevision: 0,
    });
    expect(registered).toMatchObject({
      ok: true,
      alreadyRegistered: false,
      registration: { confirmedRevision: 0 },
    });
    const retried = await t.mutation(api.receiptReview.confirmRegistration, {
      capability,
      sessionId: session.sessionId,
      operationId: "registration-retry",
      expectedRevision: 0,
    });
    expect(retried).toMatchObject({
      ok: true,
      alreadyRegistered: true,
      registration: { confirmedRevision: 0 },
    });
    const current = await t.query(api.receiptReview.getSession, {
      capability,
      sessionId: session.sessionId,
    });
    expect(current?.registration?.snapshot).toEqual(current?.draft);
    expect(current?.session.status).toBe("registered");
  });
});
