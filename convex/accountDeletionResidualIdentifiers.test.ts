// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { invitationEmailJobKey } from "../lib/domain/email/invitationJobs";
import schema from "./schema";
import { convexTestModules } from "./test.setup";

type T = ReturnType<typeof convexTest>;

const LEAVER = "https://clerk.example.test|leaver";
const LEAVER_EMAIL = "leaver@example.test";
const MEMBER = "https://clerk.example.test|member";
const REQUESTED_AT = 1_000;

const stamps = { createdAt: 1, updatedAt: 1 };

async function seedGroup(t: T, name: string, memberIds: string[]) {
  return await t.run(async (ctx) => {
    const groupId = await ctx.db.insert("groups", { name, status: "active", ...stamps });
    for (const userId of memberIds) {
      await ctx.db.insert("groupMembers", { groupId, userId, role: "owner", ...stamps });
    }
    return groupId;
  });
}

/** 作成者を持つ5テーブルに、指定した作成者の行を1件ずつ作る。 */
async function seedCreatedRows(t: T, groupId: Id<"groups">, createdByUserId: string) {
  return await t.run(async (ctx) => {
    const categoryId = await ctx.db.insert("categories", {
      groupId,
      name: "食費",
      color: "#8B5E3C",
      isActive: true,
      sortOrder: 1,
      ...stamps,
    });
    return {
      entry: await ctx.db.insert("expenseEntries", {
        groupId,
        createdByUserId,
        date: "2026-12-01",
        amount: 1280,
        categoryId,
        title: "スーパー",
        entryType: "expense",
        source: "manual",
        ...stamps,
      }),
      rule: await ctx.db.insert("recurringEntryRules", {
        groupId,
        createdByUserId,
        kind: "expense",
        title: "家賃",
        amountYen: 80000,
        categoryId,
        frequency: "monthly",
        dayOfMonth: 1,
        active: true,
        ...stamps,
      }),
      receipt: await ctx.db.insert("receipts", {
        groupId,
        createdByUserId,
        date: "2026-12-01",
        amountYen: 500,
        categoryId,
        weekStartDate: "2026-11-30",
        ...stamps,
      }),
      draft: await ctx.db.insert("aiExpenseDrafts", {
        groupId,
        createdByUserId,
        sourceType: "image_upload",
        status: "needs_review",
        documentType: "receipt",
        confidence: {},
        reviewReasons: ["user_confirmation_required"],
        ...stamps,
      }),
      batch: await ctx.db.insert("receiptAnalysisBatches", {
        groupId,
        createdByUserId,
        totalCount: 1,
        processedCount: 1,
        status: "completed",
        ...stamps,
      }),
    };
  });
}

type CreatedRows = Awaited<ReturnType<typeof seedCreatedRows>>;

async function readRows(t: T, rows: CreatedRows) {
  return await t.run(async (ctx) => ({
    entry: await ctx.db.get(rows.entry),
    rule: await ctx.db.get(rows.rule),
    receipt: await ctx.db.get(rows.receipt),
    draft: await ctx.db.get(rows.draft),
    batch: await ctx.db.get(rows.batch),
  }));
}

/** 作成者だけを除いた行。ほかの項目が変わっていないことの比較に使う。 */
function withoutCreator(rows: Awaited<ReturnType<typeof readRows>>) {
  return Object.fromEntries(
    Object.entries(rows).map(([key, row]) => {
      const { createdByUserId: _creator, ...rest } = row!;
      return [key, rest];
    }),
  );
}

async function seedDeletionRequest(t: T) {
  return await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      userId: LEAVER,
      displayName: "退会する人",
      email: LEAVER_EMAIL,
      ...stamps,
    });
    return await ctx.db.insert("accountDeletionRequests", {
      userId: LEAVER,
      clerkUserId: "clerk-leaver",
      status: "identity_deleted",
      leftGroupCount: 1,
      deletedGroupCount: 0,
      attemptCount: 0,
      maxAttempts: 6,
      createdAt: REQUESTED_AT,
      updatedAt: REQUESTED_AT,
      identityDeletedAt: REQUESTED_AT,
      recipientEmailSnapshot: LEAVER_EMAIL,
    });
  });
}

async function insertInvitation(
  t: T,
  groupId: Id<"groups">,
  fields: {
    email: string;
    token: string;
    status: "pending" | "accepted" | "revoked" | "expired";
    invitedByUserId: string;
    acceptedByUserId?: string;
    clerkInvitationId?: string;
    createdAt?: number;
  },
) {
  return await t.run(
    async (ctx) => await ctx.db.insert("groupInvitations", { groupId, ...stamps, ...fields }),
  );
}

async function finalizeUntilDone(t: T, requestId: Id<"accountDeletionRequests">, maxRuns = 60) {
  for (let run = 1; run <= maxRuns; run += 1) {
    await t.mutation(internal.accountDeletion.finalizeAccountDeletion, { requestId });
    const request = await t.run(async (ctx) => await ctx.db.get(requestId));
    if (request?.status === "completed") return run;
  }
  throw new Error("finalize did not complete");
}

describe("退会完了時の、残るグループの識別子", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("脱退済みを含む全グループで本人の作成者だけを消し、他の項目と他メンバーの作成者は変えない", async () => {
    const t = convexTest(schema, convexTestModules);
    const shared = await seedGroup(t, "共有", [MEMBER]);
    const leftLongAgo = await seedGroup(t, "以前に脱退", [MEMBER]);
    const mine = await seedCreatedRows(t, shared, LEAVER);
    const mineInLeftGroup = await seedCreatedRows(t, leftLongAgo, LEAVER);
    const others = await seedCreatedRows(t, shared, MEMBER);
    const before = await readRows(t, mine);
    const othersBefore = await readRows(t, others);
    const auditId = await t.run(
      async (ctx) =>
        await ctx.db.insert("managementAuditLogs", {
          groupId: shared,
          actorUserId: LEAVER,
          action: "spending_bulk_deleted",
          targetKind: "group",
          createdAt: 1,
        }),
    );
    const requestId = await seedDeletionRequest(t);

    await finalizeUntilDone(t, requestId);

    const after = await readRows(t, mine);
    for (const row of Object.values(after)) expect(row).not.toHaveProperty("createdByUserId");
    expect(withoutCreator(after)).toEqual(withoutCreator(before));
    for (const row of Object.values(await readRows(t, mineInLeftGroup))) {
      expect(row).not.toHaveProperty("createdByUserId");
    }
    expect(await readRows(t, others)).toEqual(othersBefore);
    const audit = await t.run(async (ctx) => await ctx.db.get(auditId));
    expect(audit?.actorUserId).toBe(LEAVER);
  });

  it("本人宛ての招待を消し、本人が送った招待は送信者だけを匿名にする", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroup(t, "共有", [MEMBER]);
    const accepted = await insertInvitation(t, groupId, {
      email: "alias+leaver@example.test",
      token: "accepted",
      status: "accepted",
      invitedByUserId: MEMBER,
      acceptedByUserId: LEAVER,
    });
    const pending = await insertInvitation(t, groupId, {
      email: LEAVER_EMAIL,
      token: "pending",
      status: "pending",
      invitedByUserId: MEMBER,
      clerkInvitationId: "clerk-inv-pending",
    });
    const sent = await insertInvitation(t, groupId, {
      email: "friend@example.test",
      token: "sent",
      status: "accepted",
      invitedByUserId: LEAVER,
      acceptedByUserId: MEMBER,
    });
    const unrelated = await insertInvitation(t, groupId, {
      email: "other@example.test",
      token: "unrelated",
      status: "pending",
      invitedByUserId: MEMBER,
    });
    const jobId = await t.run(
      async (ctx) =>
        await ctx.db.insert("transactionalEmailJobs", {
          templateType: "group_invitation",
          recipientEmail: LEAVER_EMAIL,
          normalizedRecipientEmail: LEAVER_EMAIL,
          payloadJson: JSON.stringify({ invitationUrl: "https://example.test/invite" }),
          subject: "招待",
          provider: "mock",
          status: "queued",
          attemptCount: 0,
          maxAttempts: 3,
          businessDedupeKey: invitationEmailJobKey(
            "clerk-inv-pending",
            "initial",
            "group_invitation",
          ),
          ...stamps,
        }),
    );
    const unrelatedBefore = await t.run(async (ctx) => await ctx.db.get(unrelated));
    const requestId = await seedDeletionRequest(t);

    await finalizeUntilDone(t, requestId);

    const state = await t.run(async (ctx) => ({
      accepted: await ctx.db.get(accepted),
      pending: await ctx.db.get(pending),
      sent: await ctx.db.get(sent),
      unrelated: await ctx.db.get(unrelated),
      job: await ctx.db.get(jobId),
    }));
    expect(state.accepted).toBeNull();
    expect(state.pending).toBeNull();
    expect(state.sent).toMatchObject({
      email: "friend@example.test",
      status: "accepted",
      acceptedByUserId: MEMBER,
      invitedByUserId: "deleted-user",
    });
    expect(state.unrelated).toEqual(unrelatedBefore);
    expect(state.job?.status).toBe("suppressed");
  });

  it("退会を始めた後に届いた招待と、同じメールで別の人が受諾した招待は残す", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroup(t, "共有", [MEMBER]);
    const reinvited = await insertInvitation(t, groupId, {
      email: LEAVER_EMAIL,
      token: "reinvited",
      status: "pending",
      invitedByUserId: MEMBER,
      createdAt: REQUESTED_AT + 1,
    });
    const acceptedByOther = await insertInvitation(t, groupId, {
      email: LEAVER_EMAIL,
      token: "other-account",
      status: "accepted",
      invitedByUserId: MEMBER,
      acceptedByUserId: MEMBER,
    });
    const requestId = await seedDeletionRequest(t);

    await finalizeUntilDone(t, requestId);

    const state = await t.run(async (ctx) => [
      await ctx.db.get(reinvited),
      await ctx.db.get(acceptedByOther),
    ]);
    expect(state[0]?.status).toBe("pending");
    expect(state[1]?.acceptedByUserId).toBe(MEMBER);
  });

  it("1回の上限を超える件数は分割し、全て消えるまで本人の行を残して完了にしない", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroup(t, "共有", [MEMBER]);
    await t.run(async (ctx) => {
      for (let i = 0; i < 60; i += 1) {
        await ctx.db.insert("expenseEntries", {
          groupId,
          createdByUserId: LEAVER,
          date: "2026-12-01",
          amount: i + 1,
          title: `明細${i}`,
          entryType: "income",
          source: "manual",
          ...stamps,
        });
      }
    });
    const requestId = await seedDeletionRequest(t);
    const countLeft = async () =>
      await t.run(
        async (ctx) =>
          (await ctx.db.query("expenseEntries").collect()).filter(
            (row) => row.createdByUserId !== undefined,
          ).length,
      );

    await t.mutation(internal.accountDeletion.finalizeAccountDeletion, { requestId });
    const midway = await t.run(async (ctx) => ({
      request: await ctx.db.get(requestId),
      user: await ctx.db
        .query("users")
        .withIndex("by_token_identifier", (q) => q.eq("userId", LEAVER))
        .unique(),
    }));
    expect(await countLeft()).toBe(35);
    expect(midway.request?.status).toBe("identity_deleted");
    expect(midway.user).not.toBeNull();

    await finalizeUntilDone(t, requestId);

    expect(await countLeft()).toBe(0);
    expect(
      await t.run(async (ctx) => (await ctx.db.query("expenseEntries").collect()).length),
    ).toBe(60);
  });
});
