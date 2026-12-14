// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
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

describe("AI下書きの自動登録（server結合）", () => {
  it("必須項目と信頼度がそろった抽出下書きはユーザー確認なしで ready になる", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);

    const draft = await createDraftViaExtraction(t, groupId, categoryId);

    expect(draft.status).toBe("ready");
    expect(draft.reviewReasons).not.toContain("user_confirmation_required");
  });

  it("解析確定で ready になった下書きは finalize と同じ確定で支出エントリへ登録される", async () => {
    const t = convexTest(schema, convexTestModules);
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

    const updated = await getDraft(t, draft._id);
    expect(updated?.status).toBe("registered");
    expect(updated?.registeredAt).toBeDefined();

    const entries = await t.run(async (ctx) => {
      return await ctx.db
        .query("expenseEntries")
        .withIndex("by_group_id_and_ai_expense_draft_id", (q) =>
          q.eq("groupId", groupId).eq("aiExpenseDraftId", draft._id),
        )
        .collect();
    });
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

  it("自動登録と手動登録が並行しても支出エントリは1件だけ作られる", async () => {
    const t = convexTest(schema, convexTestModules);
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

  it("LINE画像の下書きが job に紐付くとき ready なら支出エントリへ登録される", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroupWithMember(t);
    const categoryId = await seedCategory(t, groupId);
    const draft = await createDraftViaExtraction(t, groupId, categoryId);
    await t.run(async (ctx) => {
      await ctx.db.insert("lineImageJobs", {
        webhookEventId: "line-event-1",
        userId: TEST_USER_ID,
        messageId: "message-1",
        status: "pending",
        createdAt: 1,
        updatedAt: 1,
      });
    });

    await t.mutation(internal.lineWebhook.internal.markImageJobDrafted, {
      webhookEventId: "line-event-1",
      draftId: draft._id,
    });

    const updated = await getDraft(t, draft._id);
    expect(updated?.status).toBe("registered");
    const entries = await t.run(async (ctx) => {
      return await ctx.db
        .query("expenseEntries")
        .withIndex("by_group_id_and_ai_expense_draft_id", (q) =>
          q.eq("groupId", groupId).eq("aiExpenseDraftId", draft._id),
        )
        .collect();
    });
    expect(entries).toHaveLength(1);

    const job = await t.run(async (ctx) => {
      return await ctx.db
        .query("lineImageJobs")
        .withIndex("by_webhook_event_id", (q) => q.eq("webhookEventId", "line-event-1"))
        .unique();
    });
    expect(job?.status).toBe("drafted");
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
    await t.run(async (ctx) => {
      await ctx.db.insert("lineImageJobs", {
        webhookEventId: "line-event-2",
        userId: TEST_USER_ID,
        messageId: "message-2",
        status: "pending",
        createdAt: 1,
        updatedAt: 1,
      });
    });

    await t.mutation(internal.lineWebhook.internal.markImageJobDrafted, {
      webhookEventId: "line-event-2",
      draftId,
    });

    const updated = await getDraft(t, draftId);
    expect(updated?.status).toBe("needs_review");
    const entries = await t.run(async (ctx) => {
      return await ctx.db
        .query("expenseEntries")
        .withIndex("by_group_id_and_ai_expense_draft_id", (q) =>
          q.eq("groupId", groupId).eq("aiExpenseDraftId", draftId),
        )
        .collect();
    });
    expect(entries).toHaveLength(0);
  });
});
