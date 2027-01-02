// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { createSystemAdminAuditLogStore } from "../lib/convex/systemAdmin/convexSystemAdminAuditLogStore";
import schema from "./schema";
import { convexTestModules } from "./test.setup";

type T = ReturnType<typeof convexTest>;

const migration = internal.systemAdminAuditLogEmailMaskMigration;
const ADDRESS = "taro@example.com";

/** 伏せる前の形で保存された監査ログを作る。 */
async function seedLog(t: T, fields: Partial<Doc<"systemAdminAuditLogs">>) {
  return await t.run(
    async (ctx) =>
      await ctx.db.insert("systemAdminAuditLogs", {
        action: "system_admin_service_invitation_revoked",
        actorType: "system_admin",
        targetKind: "invitation",
        targetId: "inv_1",
        result: "success",
        createdAt: 1,
        ...fields,
      }),
  );
}

const readLogs = async (t: T) =>
  await t.run(async (ctx) => await ctx.db.query("systemAdminAuditLogs").take(500));

async function countAll(t: T) {
  let cursor: string | null = null;
  let total = 0;
  do {
    const page: { toMask: number; continueCursor: string | null } = await t.query(migration.count, {
      cursor,
    });
    total += page.toMask;
    cursor = page.continueCursor;
  } while (cursor !== null);
  return total;
}

describe("システム管理の監査ログのメールアドレス", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("書き込むときに、対象・移動元の表示名と理由のメールアドレスを伏せ、ほかの項目は変えない", async () => {
    const t = convexTest(schema, convexTestModules);
    await t.run(
      async (ctx) =>
        await createSystemAdminAuditLogStore(ctx).insert({
          action: "system_admin_membership_transferred",
          actorType: "system_admin",
          targetKind: "user",
          targetId: "target-id",
          targetDisplayNameSnapshot: "太郎@example.com",
          sourceUserDisplayNameSnapshot: "花子@example.com",
          sourceGroupNameSnapshot: "佐藤家",
          reason: `${ADDRESS}からの依頼`,
          createdAt: 5,
        }),
    );

    const [log] = await readLogs(t);
    expect(log).toMatchObject({
      targetId: "target-id",
      targetDisplayNameSnapshot: "太***@example.com",
      sourceUserDisplayNameSnapshot: "花***@example.com",
      sourceGroupNameSnapshot: "佐藤家",
      reason: "t***@example.comからの依頼",
      createdAt: 5,
    });
  });

  it("count は件数だけを返し、データを変えない", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedLog(t, { targetDisplayNameSnapshot: ADDRESS });
    await seedLog(t, { targetDisplayNameSnapshot: "佐藤 太郎", reason: "依頼" });
    const before = await readLogs(t);

    expect(await countAll(t)).toBe(1);
    expect(await readLogs(t)).toEqual(before);
  });

  it("複数ページの既存の監査ログを最後まで伏せ、行と対象外の項目を変えず、再実行しても変わらない", async () => {
    const t = convexTest(schema, convexTestModules);
    for (let i = 0; i < 101; i += 1) await seedLog(t, { targetDisplayNameSnapshot: ADDRESS });
    await seedLog(t, { reason: `${ADDRESS}からの依頼`, sourceUserDisplayNameSnapshot: ADDRESS });
    await seedLog(t, {
      targetDisplayNameSnapshot: "佐藤 太郎",
      reason: "会社の@example.comの方を招待",
    });
    const before = await readLogs(t);
    expect(await countAll(t)).toBe(102);

    await t.mutation(migration.executeBatch, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const after = await readLogs(t);
    const masked = (text: string | undefined) => text?.replaceAll(ADDRESS, "t***@example.com");
    expect(after).toEqual(
      before.map((log) => ({
        ...log,
        ...(log.targetDisplayNameSnapshot && {
          targetDisplayNameSnapshot: masked(log.targetDisplayNameSnapshot),
        }),
        ...(log.sourceUserDisplayNameSnapshot && {
          sourceUserDisplayNameSnapshot: masked(log.sourceUserDisplayNameSnapshot),
        }),
        ...(log.reason && { reason: masked(log.reason) }),
      })),
    );
    expect(JSON.stringify(after)).not.toContain(ADDRESS);
    expect(await countAll(t)).toBe(0);

    await t.mutation(migration.executeBatch, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await readLogs(t)).toEqual(after);
  });
});
