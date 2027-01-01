// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import schema from "./schema";
import { convexTestModules } from "./test.setup";

type T = ReturnType<typeof convexTest>;

const stamps = { createdAt: 1, updatedAt: 1 };
const DEPARTED = "user|departed";
const ALIVE = "user|alive";
const MEMBER_WITHOUT_PROFILE = "user|member-without-profile";
const LEAVING = "user|leaving";

async function seed(t: T) {
  return await t.run(async (ctx) => {
    const groupId = await ctx.db.insert("groups", { name: "共有", status: "active", ...stamps });
    await ctx.db.insert("users", { userId: ALIVE, displayName: "在籍", ...stamps });
    await ctx.db.insert("groupMembers", {
      groupId,
      userId: MEMBER_WITHOUT_PROFILE,
      role: "member",
      ...stamps,
    });
    await ctx.db.insert("accountDeletionRequests", {
      userId: LEAVING,
      clerkUserId: "clerk-leaving",
      status: "failed",
      leftGroupCount: 0,
      deletedGroupCount: 0,
      attemptCount: 0,
      maxAttempts: 6,
      ...stamps,
    });
    const entry = async (createdByUserId: string | undefined) =>
      await ctx.db.insert("expenseEntries", {
        groupId,
        createdByUserId,
        date: "2026-12-01",
        amount: 100,
        title: "明細",
        entryType: "income",
        source: "manual",
        ...stamps,
      });
    const batch = await ctx.db.insert("receiptAnalysisBatches", {
      groupId,
      createdByUserId: DEPARTED,
      totalCount: 1,
      processedCount: 1,
      status: "completed",
      ...stamps,
    });
    const invitation = async (
      token: string,
      invitedByUserId: string,
      acceptedByUserId: string | undefined,
    ) =>
      await ctx.db.insert("groupInvitations", {
        groupId,
        email: `${token}@example.test`,
        token,
        status: "accepted",
        invitedByUserId,
        acceptedByUserId,
        ...stamps,
      });
    return {
      departed: await entry(DEPARTED),
      kept: {
        alive: await entry(ALIVE),
        memberWithoutProfile: await entry(MEMBER_WITHOUT_PROFILE),
        leaving: await entry(LEAVING),
        none: await entry(undefined),
        invitation: await invitation("kept", ALIVE, ALIVE),
      },
      batch,
      accepted: await invitation("accepted", ALIVE, DEPARTED),
      sent: await invitation("sent", DEPARTED, ALIVE),
    };
  });
}

/** continueCursor が null になるまで読み取り専用の関数を繰り返し、件数を足す。 */
async function sumCounts(t: T) {
  const total = {
    creators: 0,
    acceptedInvitations: 0,
    relatedInvitations: 0,
    keptUsableInvitations: 0,
    sentInvitations: 0,
    skippedUncertain: 0,
    unresolvedInvitations: 0,
  };
  let cursor: string | undefined;
  for (let i = 0; i < 50; i += 1) {
    const page = await t.query(internal.departedUserIdentifierMigration.count, { cursor });
    total.creators += page.creators;
    total.acceptedInvitations += page.acceptedInvitations;
    total.relatedInvitations += page.relatedInvitations;
    total.keptUsableInvitations += page.keptUsableInvitations;
    total.sentInvitations += page.sentInvitations;
    total.unresolvedInvitations += page.unresolvedInvitations;
    total.skippedUncertain += page.skippedUncertain;
    if (page.continueCursor === null) return total;
    cursor = page.continueCursor;
  }
  throw new Error("count did not finish");
}

async function runToEnd(t: T) {
  await t.mutation(internal.departedUserIdentifierMigration.executeBatch, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

describe("departedUserIdentifierMigration", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("count はデータを変えず、対象と、退会済みと言い切れない行の件数を返す", async () => {
    const t = convexTest(schema, convexTestModules);
    const ids = await seed(t);

    expect(await sumCounts(t)).toEqual({
      creators: 2,
      acceptedInvitations: 1,
      relatedInvitations: 0,
      keptUsableInvitations: 0,
      sentInvitations: 1,
      skippedUncertain: 2,
      unresolvedInvitations: 0,
    });
    const entry = await t.run(async (ctx) => await ctx.db.get(ids.departed));
    expect(entry?.createdByUserId).toBe(DEPARTED);
  });

  it("退会済みの人の識別子だけを消し、在籍・所属あり・退会途中の人の行は変えない", async () => {
    const t = convexTest(schema, convexTestModules);
    const ids = await seed(t);
    const readKept = async () =>
      await t.run(async (ctx) => ({
        alive: await ctx.db.get(ids.kept.alive),
        memberWithoutProfile: await ctx.db.get(ids.kept.memberWithoutProfile),
        leaving: await ctx.db.get(ids.kept.leaving),
        none: await ctx.db.get(ids.kept.none),
        invitation: await ctx.db.get(ids.kept.invitation),
      }));
    const before = await readKept();

    await runToEnd(t);

    const after = await t.run(async (ctx) => ({
      departed: await ctx.db.get(ids.departed),
      batch: await ctx.db.get(ids.batch),
      accepted: await ctx.db.get(ids.accepted),
      sent: await ctx.db.get(ids.sent),
    }));
    expect(after.departed).toMatchObject({ amount: 100, title: "明細", updatedAt: 1 });
    expect(after.departed).not.toHaveProperty("createdByUserId");
    expect(after.batch).not.toHaveProperty("createdByUserId");
    expect(after.accepted).toBeNull();
    expect(after.sent).toMatchObject({ invitedByUserId: "deleted-user", acceptedByUserId: ALIVE });
    expect(await readKept()).toEqual(before);
  });

  it("実行後は残りが0件になり、もう一度実行しても何も変わらない", async () => {
    const t = convexTest(schema, convexTestModules);
    const ids = await seed(t);
    await runToEnd(t);
    const sent = await t.run(async (ctx) => await ctx.db.get(ids.sent));

    expect(await sumCounts(t)).toEqual({
      creators: 0,
      acceptedInvitations: 0,
      relatedInvitations: 0,
      keptUsableInvitations: 0,
      sentInvitations: 0,
      skippedUncertain: 2,
      unresolvedInvitations: 0,
    });
    await runToEnd(t);
    expect(await t.run(async (ctx) => await ctx.db.get(ids.sent))).toEqual(sent);
  });

  it("1ページを超える件数も、自分で続きを予約して最後まで処理する", async () => {
    const t = convexTest(schema, convexTestModules);
    const ids = await seed(t);
    await t.run(async (ctx) => {
      const base = await ctx.db.get(ids.departed);
      const { _id, _creationTime, ...fields } = base!;
      for (let i = 0; i < 120; i += 1) await ctx.db.insert("expenseEntries", fields);
    });

    expect((await sumCounts(t)).creators).toBe(122);
    await runToEnd(t);
    expect((await sumCounts(t)).creators).toBe(0);
  });

  it("退会した人が受諾したのと同じメール宛ての招待は、もう使えないものだけを消す", async () => {
    const now = 100 * 24 * 60 * 60 * 1000;
    vi.setSystemTime(now);
    const t = convexTest(schema, convexTestModules);
    await seed(t);
    const ids = await t.run(async (ctx) => {
      const groupId = await ctx.db.insert("groups", { name: "別", status: "active", ...stamps });
      await ctx.db.insert("users", {
        userId: "user|same-mail",
        displayName: "同じメールの在籍者",
        email: "alive-mail@example.test",
        ...stamps,
      });
      const invite = async (
        email: string,
        status: "pending" | "revoked" | "accepted",
        createdAt: number,
        acceptedByUserId?: string,
      ) =>
        await ctx.db.insert("groupInvitations", {
          groupId,
          email,
          token: `${email}-${status}-${createdAt}`,
          status,
          invitedByUserId: ALIVE,
          acceptedByUserId,
          createdAt,
          updatedAt: createdAt,
        });
      await invite("alive-mail@example.test", "accepted", 1, DEPARTED);
      return {
        revoked: await invite("accepted@example.test", "revoked", 1),
        expired: await invite("accepted@example.test", "pending", 2),
        usable: await invite("accepted@example.test", "pending", now - 1),
        aliveMail: await invite("alive-mail@example.test", "revoked", 1),
        neverRegistered: await invite("never@example.test", "revoked", 1),
        sharedMail: await (async () => {
          await invite("shared@example.test", "accepted", 1, DEPARTED);
          await invite("shared@example.test", "accepted", 2, ALIVE);
          return await invite("shared@example.test", "revoked", 3);
        })(),
      };
    });

    const before = await sumCounts(t);
    expect(before.relatedInvitations).toBe(2);
    expect(before.keptUsableInvitations).toBe(1);
    expect(before.unresolvedInvitations).toBe(1);

    await runToEnd(t);

    const left = await t.run(async (ctx) => ({
      revoked: await ctx.db.get(ids.revoked),
      expired: await ctx.db.get(ids.expired),
      usable: await ctx.db.get(ids.usable),
      aliveMail: await ctx.db.get(ids.aliveMail),
      neverRegistered: await ctx.db.get(ids.neverRegistered),
      sharedMail: await ctx.db.get(ids.sharedMail),
    }));
    expect(left.revoked).toBeNull();
    expect(left.expired).toBeNull();
    expect(left.usable?.status).toBe("pending");
    expect(left.aliveMail?.status).toBe("revoked");
    expect(left.neverRegistered?.status).toBe("revoked");
    expect(left.sharedMail?.status).toBe("revoked");
  });

  it("退会リクエストが読み取りの上限まであるときは、退会済みと言い切らず変更しない", async () => {
    const t = convexTest(schema, convexTestModules);
    const ids = await seed(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < 50; i += 1) {
        await ctx.db.insert("accountDeletionRequests", {
          userId: DEPARTED,
          clerkUserId: "clerk-departed",
          status: "completed",
          leftGroupCount: 0,
          deletedGroupCount: 0,
          attemptCount: 0,
          maxAttempts: 6,
          ...stamps,
        });
      }
    });

    await runToEnd(t);

    const entry = await t.run(async (ctx) => await ctx.db.get(ids.departed));
    expect(entry?.createdByUserId).toBe(DEPARTED);
  });

  it("不正な cursor は拒否する", async () => {
    const t = convexTest(schema, convexTestModules);
    await expect(
      t.query(internal.departedUserIdentifierMigration.count, { cursor: "unknown:" }),
    ).rejects.toThrow("invalid cursor");
  });
});
