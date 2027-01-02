// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { convexTestModules } from "./test.setup";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2027, 0, 31);
/** 保持期限（30日）の直前と直後。convex-test は mutation の中で時計を 1ms 進めるため、1秒の幅を持たせる。 */
const RETAINED_AT = NOW - 30 * DAY_MS + 1_000;
const EXPIRED_AT = NOW - 30 * DAY_MS - 1_000;
const EMAIL = "departed@example.test";

type T = ReturnType<typeof convexTest>;

async function seedAdmin(t: T) {
  return await t.run(
    async (ctx) =>
      await ctx.db.insert("users", {
        userId: "https://clerk.example.test|admin",
        displayName: "管理者",
        createdAt: 1,
        updatedAt: 1,
      }),
  );
}

/**
 * 指定した時刻に保存した、招待先のメールアドレスを持つ旧形式の通知を作る。
 * convex-test の保存時刻は前の行より必ず後になるため、新しい行より先に作る。
 */
async function seedNotification(t: T, savedAt: number, key: string) {
  vi.setSystemTime(savedAt);
  const id = await t.run(
    async (ctx) =>
      await ctx.db.insert("systemAdminNotifications", {
        action: "system_admin_group_invitation_revoked",
        recipientEmail: EMAIL,
        targetEmailSnapshot: EMAIL,
        dedupeKey: `${key}:email:${EMAIL}`,
        payloadJson: JSON.stringify({ email: EMAIL }),
        createdAt: savedAt,
      }),
  );
  vi.setSystemTime(NOW);
  return id;
}

async function seedOperation(
  t: T,
  actorUserId: Id<"users">,
  operationId: string,
  status: "started" | "completed",
  updatedAt: number,
) {
  return await t.run(
    async (ctx) =>
      await ctx.db.insert("systemAdminInvitationOperations", {
        operationId,
        type: "revoke",
        clerkInvitationId: `inv-${operationId}`,
        email: EMAIL,
        actorUserId,
        reason: "誤送信",
        status,
        createdAt: 1,
        updatedAt,
      }),
  );
}

async function runCleanup(t: T) {
  await t.mutation(internal.systemAdminCleanup.cleanupOldRecords, {});
}

describe("システム管理の記録の保持期限", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("30日を過ぎた通知だけを消し、期限内の通知は残す", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedNotification(t, EXPIRED_AT, "expired");
    const retained = await seedNotification(t, RETAINED_AT, "retained");

    await runCleanup(t);

    const rows = await t.run(
      async (ctx) => await ctx.db.query("systemAdminNotifications").take(10),
    );
    expect(rows.map((row) => row._id)).toEqual([retained]);
  });

  it("完了から30日を過ぎた招待取消の記録だけを消し、途中で止まった取消は回復のために残す", async () => {
    const t = convexTest(schema, convexTestModules);
    const admin = await seedAdmin(t);
    await seedOperation(t, admin, "completed-expired", "completed", EXPIRED_AT);
    const recent = await seedOperation(t, admin, "completed-retained", "completed", RETAINED_AT);
    const stalled = await seedOperation(t, admin, "started-expired", "started", EXPIRED_AT);

    await runCleanup(t);

    const rows = await t.run(
      async (ctx) => await ctx.db.query("systemAdminInvitationOperations").take(10),
    );
    expect(rows.map((row) => row._id)).toEqual([recent, stalled]);
  });

  it("監査ログは期限を過ぎても消さない", async () => {
    const t = convexTest(schema, convexTestModules);
    const admin = await seedAdmin(t);
    const auditId = await t.run(
      async (ctx) =>
        await ctx.db.insert("systemAdminAuditLogs", {
          action: "system_admin_group_invitation_revoked",
          actorType: "system_admin",
          actorUserId: admin,
          targetKind: "invitation",
          createdAt: EXPIRED_AT,
        }),
    );

    await runCleanup(t);

    expect(await t.run(async (ctx) => await ctx.db.get(auditId))).not.toBeNull();
  });

  it.each([
    { name: "通知", notifications: 101, operations: 1 },
    { name: "招待取消の記録", notifications: 1, operations: 101 },
  ])(
    "1回の上限を超えるのが $name だけでも、続きを予約して最後まで消す",
    async ({ notifications, operations }) => {
      const t = convexTest(schema, convexTestModules);
      for (let i = 0; i < notifications; i += 1) {
        await seedNotification(t, EXPIRED_AT - DAY_MS, `bulk-${i}`);
      }
      const admin = await seedAdmin(t);
      for (let i = 0; i < operations; i += 1) {
        await seedOperation(t, admin, `bulk-${i}`, "completed", EXPIRED_AT);
      }

      await runCleanup(t);
      await t.finishAllScheduledFunctions(vi.runAllTimers);

      const remaining = await t.run(async (ctx) => ({
        notifications: await ctx.db.query("systemAdminNotifications").take(1),
        operations: await ctx.db.query("systemAdminInvitationOperations").take(1),
      }));
      expect(remaining).toEqual({ notifications: [], operations: [] });
    },
  );
});
