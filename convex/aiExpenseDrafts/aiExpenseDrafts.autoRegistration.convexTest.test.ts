// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { convexTestModules } from "../test.setup";

const TEST_USER_ID = "auto-register-user";
const identity = {
  tokenIdentifier: TEST_USER_ID,
  subject: `clerk-${TEST_USER_ID}`,
  issuer: "https://issuer.example",
};

type TestContext = ReturnType<typeof convexTest>;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function useFakeSchedulerTimers() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
}

async function finishScheduledFunctions(t: TestContext) {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

async function listScheduledAutoRegistrations(t: TestContext) {
  return await t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect()).filter((row) =>
      row.name.includes("autoRegisterReadyDraftAsCreator"),
    ),
  );
}

async function listExpenseEntriesForDraft(
  t: TestContext,
  groupId: Id<"groups">,
  draftId: Id<"aiExpenseDrafts">,
) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("expenseEntries")
      .withIndex("by_group_id_and_ai_expense_draft_id", (q) =>
        q.eq("groupId", groupId).eq("aiExpenseDraftId", draftId),
      )
      .collect(),
  );
}

async function seedTooManyLinkedExpenseEntries(
  t: TestContext,
  groupId: Id<"groups">,
  draftId: Id<"aiExpenseDrafts">,
  categoryId: Id<"categories">,
) {
  await t.run(async (ctx) => {
    for (let index = 0; index < 101; index++) {
      await ctx.db.insert("expenseEntries", {
        groupId,
        createdByUserId: TEST_USER_ID,
        aiExpenseDraftId: draftId,
        date: "2026-12-01",
        amount: 1,
        categoryId,
        title: `既存エントリ${index}`,
        entryType: "expense",
        source: "ai_suggested",
        createdAt: 1,
        updatedAt: 1,
      });
    }
  });
}

async function deleteLinkedExpenseEntries(
  t: TestContext,
  groupId: Id<"groups">,
  draftId: Id<"aiExpenseDrafts">,
) {
  await t.run(async (ctx) => {
    const entries = await ctx.db
      .query("expenseEntries")
      .withIndex("by_group_id_and_ai_expense_draft_id", (q) =>
        q.eq("groupId", groupId).eq("aiExpenseDraftId", draftId),
      )
      .take(101);
    for (const entry of entries) {
      await ctx.db.delete(entry._id);
    }
  });
}

/** グループ・メンバー・ユーザーを用意する。 */
async function seedGroupWithMember(
  t: TestContext,
  { userId = TEST_USER_ID }: { userId?: string } = {},
): Promise<Id<"groups">> {
  return await t.run(async (ctx) => {
    const groupId = await ctx.db.insert("groups", {
      name: "自動登録テストグループ",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("users", {
      userId,
      displayName: "user",
      activeGroupId: groupId,
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("groupMembers", {
      groupId,
      userId,
      role: "owner",
      createdAt: 1,
      updatedAt: 1,
    });
    return groupId;
  });
}

async function seedCategory(
  t: TestContext,
  groupId: Id<"groups">,
  { isActive = true }: { isActive?: boolean } = {},
): Promise<Id<"categories">> {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("categories", {
      groupId,
      name: "食費",
      color: "#000000",
      isActive,
      sortOrder: 0,
      createdAt: 1,
      updatedAt: 1,
    });
  });
}

/** 解析完了済みの running job を batch ごと用意する。 */
async function seedRunningJob(
  t: TestContext,
  groupId: Id<"groups">,
): Promise<{ batchId: Id<"receiptAnalysisBatches">; jobId: Id<"receiptAnalysisImageJobs"> }> {
  return await t.run(async (ctx) => {
    const batchId = await ctx.db.insert("receiptAnalysisBatches", {
      groupId,
      createdByUserId: TEST_USER_ID,
      totalCount: 1,
      processedCount: 0,
      status: "running",
      aiReviewNotificationScheduledAt: 1,
      createdAt: 1,
      updatedAt: 1,
    });
    const jobId = await ctx.db.insert("receiptAnalysisImageJobs", {
      batchId,
      groupId,
      imageIndex: 0,
      fileName: "receipt.jpg",
      status: "running",
      createdAt: 1,
      updatedAt: 1,
    });
    return { batchId, jobId };
  });
}

/** 必須項目と信頼度がそろった抽出入力。 */
function completeExtractionArgs(categoryId: Id<"categories">) {
  return {
    documentType: "receipt" as const,
    shopName: "テスト商店",
    date: "2026-12-01",
    amountYen: 1280,
    categoryId,
    confidence: {
      documentType: 1,
      shopName: 1,
      date: 1,
      amountYen: 1,
      categoryId: 1,
    },
    warnings: [] as string[],
  };
}

/** 下書きを抽出経路で作成する。 */
async function createDraftViaExtraction(
  t: TestContext,
  groupId: Id<"groups">,
  categoryId: Id<"categories">,
) {
  return await t.mutation(internal.aiExpenseDrafts.internal.createFromExtractionForUser, {
    userId: TEST_USER_ID,
    groupId,
    ...completeExtractionArgs(categoryId),
  });
}

async function getDraft(t: TestContext, draftId: Id<"aiExpenseDrafts">) {
  return await t.run(async (ctx) => await ctx.db.get(draftId));
}

async function seedPendingLineImageJob(t: TestContext, webhookEventId: string) {
  await t.run(async (ctx) => {
    await ctx.db.insert("lineImageJobs", {
      webhookEventId,
      userId: TEST_USER_ID,
      messageId: `${webhookEventId}-message`,
      status: "pending",
      createdAt: 1,
      updatedAt: 1,
    });
  });
}

async function getLineImageJob(t: TestContext, webhookEventId: string) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("lineImageJobs")
      .withIndex("by_webhook_event_id", (q) => q.eq("webhookEventId", webhookEventId))
      .unique(),
  );
}

describe("AI下書きの自動登録（server結合）", () => {
  it("必須項目と信頼度がそろった抽出下書きはユーザー確認なしで ready になる", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);

    const draft = await createDraftViaExtraction(t, groupId, categoryId);

    expect(draft.status).toBe("ready");
    expect(draft.reviewReasons).not.toContain("user_confirmation_required");
  });

  it("解析確定で ready になった下書きは予約された自動登録で登録され、再実行しても重複しない", async () => {
    const t = convexTest(schema, convexTestModules);
    useFakeSchedulerTimers();
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);
    const { jobId } = await seedRunningJob(t, groupId);
    const draft = await createDraftViaExtraction(t, groupId, categoryId);

    await t.mutation(internal.receiptAnalysisJobs.internal.finalizeAnalysisAttempt, {
      jobId,
      expectedDraftId: null,
      newDraftId: draft._id,
      status: "ready",
    });

    const beforeRegistration = await getDraft(t, draft._id);
    expect(beforeRegistration?.status).toBe("ready");
    expect(await listScheduledAutoRegistrations(t)).toHaveLength(1);

    await finishScheduledFunctions(t);

    const updated = await getDraft(t, draft._id);
    expect(updated?.status).toBe("registered");
    expect(updated?.registeredAt).toBeDefined();

    const entries = await listExpenseEntriesForDraft(t, groupId, draft._id);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      groupId,
      aiExpenseDraftId: draft._id,
      date: "2026-12-01",
      amount: 1280,
      categoryId,
      title: "テスト商店",
      entryType: "expense",
    });

    await expect(
      t.mutation(internal.aiExpenseDrafts.internal.autoRegisterReadyDraftAsCreator, {
        draftId: draft._id,
      }),
    ).resolves.toEqual({ outcome: "already_registered" });
    await expect(listExpenseEntriesForDraft(t, groupId, draft._id)).resolves.toHaveLength(1);
  });

  it("needs_review で確定した下書きは登録されない", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);
    const { jobId } = await seedRunningJob(t, groupId);

    // 抽出内容が不完全な場合を再現するため、needs_review の下書きを直接作る
    const needsReviewDraftId = await t.run(async (ctx) => {
      return await ctx.db.insert("aiExpenseDrafts", {
        groupId,
        createdByUserId: TEST_USER_ID,
        sourceType: "image_upload",
        status: "needs_review",
        documentType: "receipt",
        shopName: "テスト商店",
        date: "2026-12-01",
        amountYen: 1280,
        categoryId,
        confidence: { shopName: 1, date: 1, amountYen: 1, categoryId: 1 },
        warnings: [],
        reviewReasons: ["low_confidence"],
        createdAt: 1,
        updatedAt: 1,
      });
    });

    await t.mutation(internal.receiptAnalysisJobs.internal.finalizeAnalysisAttempt, {
      jobId,
      expectedDraftId: null,
      newDraftId: needsReviewDraftId,
      status: "needs_review",
    });

    const updated = await getDraft(t, needsReviewDraftId);
    expect(updated?.status).toBe("needs_review");
    const entries = await t.run(async (ctx) => {
      return await ctx.db
        .query("expenseEntries")
        .withIndex("by_group_id_and_ai_expense_draft_id", (q) =>
          q.eq("groupId", groupId).eq("aiExpenseDraftId", needsReviewDraftId),
        )
        .collect();
    });
    expect(entries).toHaveLength(0);
  });

  it("自動登録に失敗したら下書きは ready のまま残り、理由が記録され、手動登録でリトライできる", async () => {
    const t = convexTest(schema, convexTestModules);
    useFakeSchedulerTimers();
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);
    const { jobId } = await seedRunningJob(t, groupId);
    const draft = await createDraftViaExtraction(t, groupId, categoryId);

    // 解析確定までの間にカテゴリが無効化された状態を再現する
    await t.run(async (ctx) => {
      await ctx.db.patch(categoryId, { isActive: false });
    });

    await t.mutation(internal.receiptAnalysisJobs.internal.finalizeAnalysisAttempt, {
      jobId,
      expectedDraftId: null,
      newDraftId: draft._id,
      status: "ready",
    });

    const finalizedDraft = await getDraft(t, draft._id);
    expect(finalizedDraft?.status).toBe("ready");
    expect(finalizedDraft?.autoRegistrationError).toBeUndefined();

    await finishScheduledFunctions(t);

    const failedDraft = await getDraft(t, draft._id);
    expect(failedDraft?.status).toBe("ready");
    expect(typeof failedDraft?.autoRegistrationError).toBe("string");
    expect(failedDraft?.autoRegistrationError?.length).toBeGreaterThan(0);

    const job = await t.run(async (ctx) => await ctx.db.get(jobId));
    expect(job?.status).toBe("ready");

    // カテゴリを再有効化すると、手動のまとめて登録でリトライできる
    await t.run(async (ctx) => {
      await ctx.db.patch(categoryId, { isActive: true });
    });
    await t
      .withIdentity(identity)
      .mutation(api.aiExpenseDrafts.mutations.registerReadyDraftsAsExpenseEntries, {
        draftIds: [draft._id],
      });

    const registered = await getDraft(t, draft._id);
    expect(registered?.status).toBe("registered");
    expect(registered?.autoRegistrationError).toBeUndefined();
  });

  it("自動登録は作成者の現在のグループ所属を検証する", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);
    const draft = await createDraftViaExtraction(t, groupId, categoryId);
    await t.run(async (ctx) => {
      const membership = await ctx.db
        .query("groupMembers")
        .withIndex("by_group_id_and_user_id", (q) =>
          q.eq("groupId", groupId).eq("userId", TEST_USER_ID),
        )
        .unique();
      if (membership !== null) {
        await ctx.db.delete(membership._id);
      }
    });

    const result = await t.mutation(
      internal.aiExpenseDrafts.internal.autoRegisterReadyDraftAsCreator,
      {
        draftId: draft._id,
      },
    );

    expect(result).toEqual({
      outcome: "failed",
      reason: expect.stringContaining("グループにいない"),
    });
    expect((await getDraft(t, draft._id))?.status).toBe("ready");
    await expect(listExpenseEntriesForDraft(t, groupId, draft._id)).resolves.toHaveLength(0);
  });

  it("自動登録の予期しない例外でも解析確定は残り、原因解消後に手動登録できる", async () => {
    const t = convexTest(schema, convexTestModules);
    useFakeSchedulerTimers();
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);
    const { jobId } = await seedRunningJob(t, groupId);
    const draft = await createDraftViaExtraction(t, groupId, categoryId);
    await seedTooManyLinkedExpenseEntries(t, groupId, draft._id, categoryId);

    await expect(
      t.mutation(internal.receiptAnalysisJobs.internal.finalizeAnalysisAttempt, {
        jobId,
        expectedDraftId: null,
        newDraftId: draft._id,
        status: "ready",
      }),
    ).resolves.toEqual({ applied: true });

    const job = await t.run(async (ctx) => await ctx.db.get(jobId));
    expect(job).toMatchObject({ status: "ready", draftId: draft._id });
    expect((await getDraft(t, draft._id))?.status).toBe("ready");
    expect(await listScheduledAutoRegistrations(t)).toHaveLength(1);

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await finishScheduledFunctions(t);
    errorSpy.mockRestore();

    const failedDraft = await getDraft(t, draft._id);
    expect(failedDraft?.status).toBe("ready");
    expect(failedDraft?.autoRegistrationError).toBeUndefined();
    expect((await listScheduledAutoRegistrations(t)).map((row) => row.state.kind)).toEqual([
      "failed",
    ]);
    await expect(listExpenseEntriesForDraft(t, groupId, draft._id)).resolves.toHaveLength(101);

    await deleteLinkedExpenseEntries(t, groupId, draft._id);
    await t
      .withIdentity(identity)
      .mutation(api.aiExpenseDrafts.mutations.registerReadyDraftsAsExpenseEntries, {
        draftIds: [draft._id],
      });

    const registered = await getDraft(t, draft._id);
    expect(registered?.status).toBe("registered");
    await expect(listExpenseEntriesForDraft(t, groupId, draft._id)).resolves.toHaveLength(1);
  });

  it("自動登録と手動登録が並行しても支出エントリは1件だけ作られる", async () => {
    const t = convexTest(schema, convexTestModules);
    useFakeSchedulerTimers();
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);
    const { jobId } = await seedRunningJob(t, groupId);
    const draft = await createDraftViaExtraction(t, groupId, categoryId);

    const results = await Promise.allSettled([
      t.mutation(internal.receiptAnalysisJobs.internal.finalizeAnalysisAttempt, {
        jobId,
        expectedDraftId: null,
        newDraftId: draft._id,
        status: "ready",
      }),
      t
        .withIdentity(identity)
        .mutation(api.aiExpenseDrafts.mutations.registerReadyDraftsAsExpenseEntries, {
          draftIds: [draft._id],
        }),
    ]);

    // 少なくとも片方は成功する（競合で片方が失敗してもよい）
    expect(results.some((result) => result.status === "fulfilled")).toBe(true);

    await finishScheduledFunctions(t);

    const entries = await t.run(async (ctx) => {
      return await ctx.db
        .query("expenseEntries")
        .withIndex("by_group_id_and_ai_expense_draft_id", (q) =>
          q.eq("groupId", groupId).eq("aiExpenseDraftId", draft._id),
        )
        .collect();
    });
    expect(entries).toHaveLength(1);
    const updated = await getDraft(t, draft._id);
    expect(updated?.status).toBe("registered");
  });

  it("レビュー修正で ready になった下書きは保存と同時に登録される", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);
    const draftId = await t.run(async (ctx) => {
      return await ctx.db.insert("aiExpenseDrafts", {
        groupId,
        createdByUserId: TEST_USER_ID,
        sourceType: "image_upload",
        status: "needs_review",
        documentType: "receipt",
        shopName: "テスト商店",
        date: "2026-12-01",
        amountYen: 1280,
        categoryId,
        confidence: { shopName: 1, date: 1, amountYen: 1, categoryId: 1 },
        warnings: [],
        reviewReasons: ["user_confirmation_required"],
        createdAt: 1,
        updatedAt: 1,
      });
    });

    const updated = await t
      .withIdentity(identity)
      .mutation(api.aiExpenseDrafts.mutations.updateForReview, {
        draftId,
        documentType: "receipt",
        shopName: "テスト商店",
        date: "2026-12-01",
        amountYen: 1280,
        categoryId,
      });

    expect(updated.status).toBe("registered");

    const entries = await t.run(async (ctx) => {
      return await ctx.db
        .query("expenseEntries")
        .withIndex("by_group_id_and_ai_expense_draft_id", (q) =>
          q.eq("groupId", groupId).eq("aiExpenseDraftId", draftId),
        )
        .collect();
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.amount).toBe(1280);
  });

  it("LINE画像の下書きは job 紐付けのcommit後に予約された自動登録で登録される", async () => {
    const t = convexTest(schema, convexTestModules);
    useFakeSchedulerTimers();
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);
    const draft = await createDraftViaExtraction(t, groupId, categoryId);
    await seedPendingLineImageJob(t, "line-event-1");

    await expect(
      t.mutation(internal.lineWebhook.internal.markImageJobDrafted, {
        webhookEventId: "line-event-1",
        draftId: draft._id,
      }),
    ).resolves.toEqual({ autoRegistrationScheduled: true });

    expect(await getLineImageJob(t, "line-event-1")).toMatchObject({
      status: "drafted",
      draftId: draft._id,
    });
    expect((await getDraft(t, draft._id))?.status).toBe("ready");
    expect(await listScheduledAutoRegistrations(t)).toHaveLength(1);

    await finishScheduledFunctions(t);

    const updated = await getDraft(t, draft._id);
    expect(updated?.status).toBe("registered");
    await expect(listExpenseEntriesForDraft(t, groupId, draft._id)).resolves.toHaveLength(1);

    await expect(
      t.mutation(internal.aiExpenseDrafts.internal.autoRegisterReadyDraftAsCreator, {
        draftId: draft._id,
      }),
    ).resolves.toEqual({ outcome: "already_registered" });
    await expect(listExpenseEntriesForDraft(t, groupId, draft._id)).resolves.toHaveLength(1);
  });

  it("LINE画像の自動登録が例外で失敗しても job 紐付けと ready 下書きは残る", async () => {
    const t = convexTest(schema, convexTestModules);
    useFakeSchedulerTimers();
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);
    const draft = await createDraftViaExtraction(t, groupId, categoryId);
    await seedPendingLineImageJob(t, "line-event-unexpected-failure");
    await seedTooManyLinkedExpenseEntries(t, groupId, draft._id, categoryId);

    await expect(
      t.mutation(internal.lineWebhook.internal.markImageJobDrafted, {
        webhookEventId: "line-event-unexpected-failure",
        draftId: draft._id,
      }),
    ).resolves.toEqual({ autoRegistrationScheduled: true });

    expect(await getLineImageJob(t, "line-event-unexpected-failure")).toMatchObject({
      status: "drafted",
      draftId: draft._id,
    });
    expect((await getDraft(t, draft._id))?.status).toBe("ready");

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await finishScheduledFunctions(t);
    errorSpy.mockRestore();

    expect((await getDraft(t, draft._id))?.status).toBe("ready");
    expect((await listScheduledAutoRegistrations(t)).map((row) => row.state.kind)).toEqual([
      "failed",
    ]);
    await expect(listExpenseEntriesForDraft(t, groupId, draft._id)).resolves.toHaveLength(101);

    await deleteLinkedExpenseEntries(t, groupId, draft._id);
    await t
      .withIdentity(identity)
      .mutation(api.aiExpenseDrafts.mutations.registerReadyDraftsAsExpenseEntries, {
        draftIds: [draft._id],
      });

    expect((await getDraft(t, draft._id))?.status).toBe("registered");
    await expect(listExpenseEntriesForDraft(t, groupId, draft._id)).resolves.toHaveLength(1);
  });

  it("LINE画像の下書きが needs_review なら登録されず下書きが残る", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);
    const draftId = await t.run(async (ctx) => {
      return await ctx.db.insert("aiExpenseDrafts", {
        groupId,
        createdByUserId: TEST_USER_ID,
        sourceType: "image_upload",
        status: "needs_review",
        documentType: "receipt",
        shopName: "テスト商店",
        date: "2026-12-01",
        amountYen: 1280,
        categoryId,
        confidence: { shopName: 1, date: 1, amountYen: 1, categoryId: 1 },
        warnings: [],
        reviewReasons: ["low_confidence"],
        createdAt: 1,
        updatedAt: 1,
      });
    });
    await seedPendingLineImageJob(t, "line-event-2");

    await expect(
      t.mutation(internal.lineWebhook.internal.markImageJobDrafted, {
        webhookEventId: "line-event-2",
        draftId,
      }),
    ).resolves.toEqual({ autoRegistrationScheduled: false });

    const updated = await getDraft(t, draftId);
    expect(updated?.status).toBe("needs_review");
    expect(await listScheduledAutoRegistrations(t)).toHaveLength(0);
    await expect(listExpenseEntriesForDraft(t, groupId, draftId)).resolves.toHaveLength(0);
  });
});
