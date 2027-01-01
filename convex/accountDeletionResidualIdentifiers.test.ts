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
/** Clerk のアカウントを削除した時刻。これより後の招待は、新しいアカウント宛てとして残す。 */
const IDENTITY_DELETED_AT = 5_000;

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

async function seedDeletionRequest(t: T, userEmail: string | undefined = LEAVER_EMAIL) {
  return await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      userId: LEAVER,
      displayName: "退会する人",
      email: userEmail,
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
      identityDeletedAt: IDENTITY_DELETED_AT,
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

/** 本番と同じ入口を1回だけ起動し、以降は自己再予約だけで進める。 */
async function runDeletion(t: T, requestId: Id<"accountDeletionRequests">) {
  await t.action(internal.accountDeletionActions.processAccountDeletion, { requestId });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  const request = await t.run(async (ctx) => await ctx.db.get(requestId));
  expect(request?.status).toBe("completed");
}

describe("退会完了時の、残るグループの識別子", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // 完了メールの送信ジョブまで、外部へ送らずに進める。
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("APP_BASE_URL", "http://localhost:5173");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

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

    await runDeletion(t, requestId);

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

    await runDeletion(t, requestId);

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

  it("アカウントを削除した後に届いた招待と、同じメールで別の人が受諾した招待は残す", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroup(t, "共有", [MEMBER]);
    const reinvited = await insertInvitation(t, groupId, {
      email: LEAVER_EMAIL,
      token: "reinvited",
      status: "pending",
      invitedByUserId: MEMBER,
      createdAt: IDENTITY_DELETED_AT + 1,
    });
    const acceptedByOther = await insertInvitation(t, groupId, {
      email: LEAVER_EMAIL,
      token: "other-account",
      status: "accepted",
      invitedByUserId: MEMBER,
      acceptedByUserId: MEMBER,
    });
    const requestId = await seedDeletionRequest(t);

    await runDeletion(t, requestId);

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
    await t.run(
      async (ctx) => await ctx.db.patch(requestId, { status: "finalization_retry_wait" }),
    );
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
    expect(midway.request?.updatedAt).toBeGreaterThan(REQUESTED_AT);
    expect(midway.user).not.toBeNull();

    await runDeletion(t, requestId);

    expect(await countLeft()).toBe(0);
    expect(
      await t.run(async (ctx) => (await ctx.db.query("expenseEntries").collect()).length),
    ).toBe(60);
  });

  it("申請からアカウントの削除までの間に作られた、本人宛ての招待も消す", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroup(t, "共有", [MEMBER]);
    const during = await insertInvitation(t, groupId, {
      email: LEAVER_EMAIL,
      token: "during-deletion",
      status: "pending",
      invitedByUserId: MEMBER,
      createdAt: IDENTITY_DELETED_AT - 1,
    });
    const requestId = await seedDeletionRequest(t);

    await runDeletion(t, requestId);

    expect(await t.run(async (ctx) => await ctx.db.get(during))).toBeNull();
  });

  it("プロフィールにメールが無くても、退会の申請時に控えたメール宛ての招待を消す", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroup(t, "共有", [MEMBER]);
    const invitation = await insertInvitation(t, groupId, {
      email: LEAVER_EMAIL,
      token: "snapshot-email",
      status: "revoked",
      invitedByUserId: MEMBER,
    });
    const requestId = await seedDeletionRequest(t, "");
    await t.run(async (ctx) => {
      const user = await ctx.db
        .query("users")
        .withIndex("by_token_identifier", (q) => q.eq("userId", LEAVER))
        .unique();
      await ctx.db.patch(user!._id, { email: undefined });
    });

    await runDeletion(t, requestId);

    expect(await t.run(async (ctx) => await ctx.db.get(invitation))).toBeNull();
  });

  it("離脱するグループでは、Gmailの別表記宛ての招待も消し、別の宛先の招待は残す", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroup(t, "共有", [MEMBER, LEAVER]);
    const aliases = [
      await insertInvitation(t, groupId, {
        email: "leaver.name@gmail.com",
        token: "alias-pending",
        status: "pending",
        invitedByUserId: MEMBER,
      }),
      await insertInvitation(t, groupId, {
        email: "leavername+home@gmail.com",
        token: "alias-revoked",
        status: "revoked",
        invitedByUserId: MEMBER,
      }),
    ];
    const other = await insertInvitation(t, groupId, {
      email: "another@gmail.com",
      token: "another",
      status: "pending",
      invitedByUserId: MEMBER,
    });
    const acceptedByOther = await insertInvitation(t, groupId, {
      email: "leaver.name@gmail.com",
      token: "alias-accepted-by-other",
      status: "accepted",
      invitedByUserId: MEMBER,
      acceptedByUserId: MEMBER,
    });
    const requestId = await seedDeletionRequest(t, "leavername@gmail.com");
    await t.run(
      async (ctx) =>
        await ctx.db.patch(requestId, { status: "requested", identityDeletedAt: undefined }),
    );

    await t.mutation(internal.accountDeletion.prepareAccountDeletionBatch, { requestId });

    const state = await t.run(async (ctx) => ({
      aliases: await Promise.all(aliases.map(async (id) => await ctx.db.get(id))),
      other: await ctx.db.get(other),
      acceptedByOther: await ctx.db.get(acceptedByOther),
    }));
    expect(state.aliases).toEqual([null, null]);
    expect(state.other?.status).toBe("pending");
    expect(state.acceptedByOther?.acceptedByUserId).toBe(MEMBER);
  });

  it("識別子を取り除いた後の回で失敗しても、再試行を予約し、原因が直れば完了する", async () => {
    const t = convexTest(schema, convexTestModules);
    const groupId = await seedGroup(t, "共有", [MEMBER]);
    const rows = await seedCreatedRows(t, groupId, LEAVER);
    const requestId = await seedDeletionRequest(t);

    // 1回目は成功させ、自己再予約された2回目以降を、本人の行の重複で失敗させる。
    await t.action(internal.accountDeletionActions.processAccountDeletion, { requestId });
    const duplicateId = await t.run(
      async (ctx) =>
        await ctx.db.insert("users", { userId: LEAVER, displayName: "重複", ...stamps }),
    );
    for (let i = 0; i < 20; i += 1) {
      vi.advanceTimersByTime(1);
      await t.finishInProgressScheduledFunctions();
    }
    const failed = await t.run(async (ctx) => await ctx.db.get(requestId));
    expect(failed?.status).toBe("finalization_retry_wait");
    expect(failed?.nextRetryAt).toBeDefined();
    expect((await readRows(t, rows)).entry).not.toHaveProperty("createdByUserId");

    await t.run(async (ctx) => await ctx.db.delete(duplicateId));
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const done = await t.run(async (ctx) => await ctx.db.get(requestId));
    expect(done?.status).toBe("completed");
  });
});

describe("recoverStrandedRequests（完了処理の途中で止まった退会）", () => {
  const NOW = 100 * 24 * 60 * 60 * 1000;
  const HOUR = 60 * 60 * 1000;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it.each([
    ["identity_deleted", HOUR + 1, 1],
    ["identity_deleted", HOUR - 1, 0],
    ["finalization_retry_wait", 7 * HOUR + 1, 1],
    ["finalization_retry_wait", 7 * HOUR - 1, 0],
  ] as const)(
    "%s のまま %i ms 進んでいないとき、再開の予約は %i 件",
    async (status, idleMs, expected) => {
      const t = convexTest(schema, convexTestModules);
      const requestId = await seedDeletionRequest(t);
      await t.run(
        async (ctx) => await ctx.db.patch(requestId, { status, updatedAt: NOW - idleMs }),
      );

      await t.mutation(internal.accountDeletion.recoverStrandedRequests, {});

      const scheduled = await t.run(
        async (ctx) => await ctx.db.system.query("_scheduled_functions").collect(),
      );
      expect(scheduled).toHaveLength(expected);

      // 再開した行は「進んだ」扱いになり、次の cron で同じ行だけが選ばれ続けない。
      await t.mutation(internal.accountDeletion.recoverStrandedRequests, {});
      const rescheduled = await t.run(
        async (ctx) => await ctx.db.system.query("_scheduled_functions").collect(),
      );
      expect(rescheduled).toHaveLength(expected);
    },
  );
});
