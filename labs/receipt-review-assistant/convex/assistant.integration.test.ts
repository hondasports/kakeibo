import { afterEach, describe, expect, test, vi } from "vitest";
import { defineTestApp } from "convex-test";
import agentTest from "@convex-dev/agent/test";
import * as assistant from "./assistant";
import * as receiptReview from "./receiptReview";
import schema from "./schema";
import { buildDraftFromExtractedReceipt, isValidReceiptImageDataUrl } from "../shared/receiptImage";

const app = defineTestApp({ schema, components: { agent: agentTest } }).defineModules({
  assistant,
  receiptReview,
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("receipt review Agent integration", () => {
  test("uses one persistent Thread per session, saves guarded proposals, and has no registration tool", async () => {
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_ENABLED", "true");
    vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:3210");
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_MODEL", "stub");
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_OPENAI_API_KEY", "");

    const t = app.createTest();
    const { capability } = await t.mutation(app.api.receiptReview.createLocalCapability, {});
    const first = await t.mutation(app.api.receiptReview.createSession, {
      capability,
      fixtureId: "categoryReview",
    });
    const second = await t.mutation(app.api.receiptReview.createSession, {
      capability,
      fixtureId: "categoryReview",
    });

    const firstTurn = await t.action(app.api.assistant.sendMessage, {
      capability,
      sessionId: first.sessionId,
      requestId: "turn-first",
      expectedRevision: 0,
      message: "日用品にして",
    });
    expect(firstTurn.accepted).toBe(true);

    const firstSnapshot = await t.query(app.api.receiptReview.getSession, {
      capability,
      sessionId: first.sessionId,
    });
    expect(firstSnapshot.session.threadId).toEqual(expect.any(String));
    const firstThreadId = firstSnapshot.session.threadId;

    const firstProposal = await t.run(async (ctx) =>
      ctx.db
        .query("labReviewProposals")
        .withIndex("by_session_and_request", (q) =>
          q.eq("sessionId", first.sessionId).eq("requestId", "turn-first"),
        )
        .unique(),
    );
    expect(firstProposal?.status).toBe("pending");
    expect(firstProposal?.commands).toContainEqual({
      type: "set_item",
      itemId: "detergent-02",
      field: "categoryId",
      value: "household",
    });

    const firstMessages = await t.query(app.api.assistant.listMessages, {
      capability,
      sessionId: first.sessionId,
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(firstMessages.page.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(firstMessages.page)).not.toContain("関連下書き");
    expect(JSON.stringify(firstMessages.page)).not.toContain("取り消し可能な直近AI操作");

    await t.run(async (ctx) => {
      const usage = await ctx.db.query("labReviewUsage").first();
      if (usage) await ctx.db.patch(usage._id, { lastRequestAt: Date.now() - 2_000 });
    });
    const secondTurn = await t.action(app.api.assistant.sendMessage, {
      capability,
      sessionId: first.sessionId,
      requestId: "turn-second",
      expectedRevision: 0,
      message: "そう。あとパンは食費で、朝ごはん用とメモして",
    });
    expect(secondTurn.accepted).toBe(true);
    const afterSecondTurn = await t.query(app.api.receiptReview.getSession, {
      capability,
      sessionId: first.sessionId,
    });
    expect(afterSecondTurn.session.threadId).toBe(firstThreadId);
    const secondProposal = await t.run(async (ctx) =>
      ctx.db
        .query("labReviewProposals")
        .withIndex("by_session_and_request", (q) =>
          q.eq("sessionId", first.sessionId).eq("requestId", "turn-second"),
        )
        .unique(),
    );
    expect(secondProposal?.commands).toEqual(
      expect.arrayContaining([
        { type: "set_item", itemId: "detergent-02", field: "categoryId", value: "household" },
        { type: "set_item", itemId: "bread-03", field: "categoryId", value: "food" },
        { type: "set_item", itemId: "bread-03", field: "memo", value: "朝ごはん用" },
      ]),
    );

    await t.run(async (ctx) => {
      const usage = await ctx.db.query("labReviewUsage").first();
      if (usage) await ctx.db.patch(usage._id, { lastRequestAt: Date.now() - 2_000 });
    });
    const otherSessionTurn = await t.action(app.api.assistant.sendMessage, {
      capability,
      sessionId: second.sessionId,
      requestId: "turn-other-session",
      expectedRevision: 0,
      message: "洗剤は日用品にして",
    });
    expect(otherSessionTurn.accepted).toBe(true);
    const otherSnapshot = await t.query(app.api.receiptReview.getSession, {
      capability,
      sessionId: second.sessionId,
    });
    expect(otherSnapshot.session.threadId).toEqual(expect.any(String));
    expect(otherSnapshot.session.threadId).not.toBe(firstThreadId);

    expect(assistant.receiptReviewToolNames).not.toContain("registerExpense");
    expect(assistant.receiptReviewToolNames).not.toContain("registerReceipt");
  });

  test("missing dedicated key makes no model call and leaves guarded manual edits available", async () => {
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_ENABLED", "true");
    vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:3210");
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_MODEL", "openai");
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_OPENAI_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "root-key-must-not-be-used");

    const t = app.createTest();
    const { capability } = await t.mutation(app.api.receiptReview.createLocalCapability, {});
    const { sessionId } = await t.mutation(app.api.receiptReview.createSession, {
      capability,
      fixtureId: "categoryReview",
    });

    await expect(
      t.action(app.api.assistant.sendMessage, {
        capability: "0".repeat(64),
        sessionId,
        requestId: "unauthorized",
        expectedRevision: 0,
        message: "日用品にして",
      }),
    ).rejects.toThrow();

    const turn = await t.action(app.api.assistant.sendMessage, {
      capability,
      sessionId,
      requestId: "missing-model-key",
      expectedRevision: 0,
      message: "日用品にして",
    });
    expect(turn).toMatchObject({ accepted: true, modelAvailable: false });
    const messages = await t.query(app.api.assistant.listMessages, {
      capability,
      sessionId,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(messages.page.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(messages.page)).not.toContain("関連下書き");

    const manual = await t.mutation(app.api.receiptReview.commitManualChange, {
      capability,
      sessionId,
      operationId: "manual-after-model-disabled",
      expectedRevision: 0,
      commands: [
        { type: "set_item", itemId: "detergent-02", field: "categoryId", value: "household" },
      ],
    });
    expect(manual).toMatchObject({ ok: true, revision: 1 });
  });

  test("rate limits generation before a model call", async () => {
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_ENABLED", "true");
    vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:3210");
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_MODEL", "disabled");

    const t = app.createTest();
    const { capability } = await t.mutation(app.api.receiptReview.createLocalCapability, {});
    const { sessionId } = await t.mutation(app.api.receiptReview.createSession, {
      capability,
      fixtureId: "categoryReview",
    });

    for (let index = 0; index < 24; index += 1) {
      await t.run(async (ctx) => {
        const usage = await ctx.db.query("labReviewUsage").first();
        if (usage) await ctx.db.patch(usage._id, { lastRequestAt: Date.now() - 2_000 });
      });
      const result = await t.action(app.api.assistant.sendMessage, {
        capability,
        sessionId,
        requestId: `limited-${index}`,
        expectedRevision: 0,
        message: "日用品にして",
      });
      expect(result.accepted).toBe(true);
      expect(result.modelAvailable).toBe(false);
    }

    await t.run(async (ctx) => {
      const usage = await ctx.db.query("labReviewUsage").first();
      if (usage) await ctx.db.patch(usage._id, { lastRequestAt: Date.now() - 2_000 });
    });
    const limited = await t.action(app.api.assistant.sendMessage, {
      capability,
      sessionId,
      requestId: "limited-24",
      expectedRevision: 0,
      message: "日用品にして",
    });
    expect(limited).toMatchObject({ accepted: false, reason: "rate_limited" });
  });

  test("discards a delayed conversation result after a manual revision wins", async () => {
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_ENABLED", "true");
    vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:3210");

    const t = app.createTest();
    const { capability } = await t.mutation(app.api.receiptReview.createLocalCapability, {});
    const { sessionId } = await t.mutation(app.api.receiptReview.createSession, {
      capability,
      fixtureId: "categoryReview",
    });
    const reserved = await t.mutation(app.internal.receiptReview.reserveGeneration, {
      capability,
      sessionId,
      requestId: "slow-response",
      kind: "message",
      expectedRevision: 0,
    });
    expect(reserved.accepted).toBe(true);

    const manual = await t.mutation(app.api.receiptReview.commitManualChange, {
      capability,
      sessionId,
      operationId: "manual-wins",
      expectedRevision: 0,
      commands: [{ type: "set_item", itemId: "milk-01", field: "amountYen", value: 970 }],
    });
    expect(manual).toMatchObject({ ok: true, revision: 1 });

    const delayedWrite = await t.mutation(app.internal.assistant.saveConversation, {
      capability,
      sessionId,
      requestId: "slow-response",
      expectedRevision: 0,
      userMessage: "牛乳の金額を直して",
      assistantMessage: "古い返答",
    });
    expect(delayedWrite).toMatchObject({ saved: false, currentRevision: 1 });
    const messages = await t.query(app.api.assistant.listMessages, {
      capability,
      sessionId,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(messages.page).toHaveLength(0);
  });

  test("model failure records no prompt context and keeps the user's message and manual path", async () => {
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_ENABLED", "true");
    vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:3210");
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_MODEL", "stub-fail");

    const t = app.createTest();
    const { capability } = await t.mutation(app.api.receiptReview.createLocalCapability, {});
    const { sessionId } = await t.mutation(app.api.receiptReview.createSession, {
      capability,
      fixtureId: "categoryReview",
    });
    const failed = await t.action(app.api.assistant.sendMessage, {
      capability,
      sessionId,
      requestId: "stub-failure",
      expectedRevision: 0,
      message: "洗剤は日用品にして",
    });
    expect(failed).toMatchObject({ accepted: true, error: "assistant_unavailable" });

    const messages = await t.query(app.api.assistant.listMessages, {
      capability,
      sessionId,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(messages.page.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(messages.page)).toContain("洗剤は日用品にして");
    expect(JSON.stringify(messages.page)).not.toContain("関連下書き");

    const manual = await t.mutation(app.api.receiptReview.commitManualChange, {
      capability,
      sessionId,
      operationId: "manual-after-model-failure",
      expectedRevision: 0,
      commands: [
        { type: "set_item", itemId: "detergent-02", field: "categoryId", value: "household" },
      ],
    });
    expect(manual).toMatchObject({ ok: true, revision: 1 });
  });

  test("returns the question text for ask tool calls instead of proposal copy", async () => {
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_ENABLED", "true");
    vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:3210");
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_MODEL", "stub");

    const t = app.createTest();
    const { capability } = await t.mutation(app.api.receiptReview.createLocalCapability, {});
    const { sessionId } = await t.mutation(app.api.receiptReview.createSession, {
      capability,
      fixtureId: "categoryReview",
    });
    const res = await t.action(app.api.assistant.sendMessage, {
      capability,
      sessionId,
      requestId: "greeting-ask",
      expectedRevision: 0,
      message: "こんにちは",
    });
    expect(res).toMatchObject({ accepted: true });

    const messages = await t.query(app.api.assistant.listMessages, {
      capability,
      sessionId,
      paginationOpts: { numItems: 10, cursor: null },
    });
    const serialized = JSON.stringify(messages.page);
    expect(serialized).toContain("洗剤のカテゴリを日用品にしてええ？");
    expect(serialized).not.toContain("変更案を用意したで");
  });

  test("accepts explicit user messages while session is ready before registration", async () => {
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_ENABLED", "true");
    vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:3210");
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_MODEL", "stub");

    const t = app.createTest();
    const { capability } = await t.mutation(app.api.receiptReview.createLocalCapability, {});
    const { sessionId } = await t.mutation(app.api.receiptReview.createSession, {
      capability,
      fixtureId: "ready",
    });
    const res = await t.action(app.api.assistant.sendMessage, {
      capability,
      sessionId,
      requestId: "ready-user-edit",
      expectedRevision: 0,
      message: "牛乳を950円にして",
    });
    expect(res).toMatchObject({ accepted: true });
  });

  test("analyzeReceiptImage validates image format, works in stub mode, and never falls back to OPENAI_API_KEY", async () => {
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_ENABLED", "true");
    vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:3210");
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_MODEL", "stub");

    const tinyPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=";
    expect(isValidReceiptImageDataUrl(tinyPng)).toBe(true);
    expect(isValidReceiptImageDataUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBe(false);

    const normalized = buildDraftFromExtractedReceipt({
      documentType: "receipt",
      shopName: "テストスーパー",
      date: "2026-12-27",
      amountYen: 450,
      categoryId: null,
      warnings: [],
      items: [
        { itemName: "りんご", amountYen: 500, categoryId: "food" },
        { itemName: "値引き", amountYen: -50, categoryId: "food" },
      ],
    });
    expect(normalized.items.map((item) => [item.id, item.lineType])).toEqual([
      ["img-item-1", "item"],
      ["img-item-2", "discount"],
    ]);

    const t = app.createTest();
    const { capability } = await t.mutation(app.api.receiptReview.createLocalCapability, {});

    const bad = await t.action(app.api.assistant.analyzeReceiptImage, {
      capability,
      imageDataUrl: "https://example.com/receipt.png",
    });
    expect(bad).toEqual({ ok: false, error: "invalid_image" });

    const stubResult = await t.action(app.api.assistant.analyzeReceiptImage, {
      capability,
      imageDataUrl: tinyPng,
    });
    expect(stubResult).toMatchObject({ ok: true, mode: "stub", revision: 0 });

    // Switch to openai mode with only generic OPENAI_API_KEY set -> must fail closed.
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_MODEL", "openai");
    vi.stubEnv("RECEIPT_ASSISTANT_LAB_OPENAI_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "root-key-must-not-be-used");

    const t2 = app.createTest();
    const { capability: cap2 } = await t2.mutation(app.api.receiptReview.createLocalCapability, {});
    const missingKey = await t2.action(app.api.assistant.analyzeReceiptImage, {
      capability: cap2,
      imageDataUrl: tinyPng,
    });
    expect(missingKey).toEqual({ ok: false, error: "api_key_missing" });
  });
});
