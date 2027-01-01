// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { internal } from "./_generated/api";
import schema from "./schema";
import { convexTestModules } from "./test.setup";
import { createClerkTestIdentity as identity } from "./testUtils/common";

async function seed(t: ReturnType<typeof convexTest>, owner = false) {
  return t.run(async (ctx) => {
    const admin = await ctx.db.insert("users", {
      userId: "admin",
      displayName: "管理者",
      createdAt: 1,
      updatedAt: 1,
    });
    const target = await ctx.db.insert("users", {
      userId: "target",
      displayName: "対象member",
      email: "target@example.test",
      createdAt: 1,
      updatedAt: 1,
    });
    const group = await ctx.db.insert("groups", {
      name: "owner不在家計",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("systemAdmins", {
      userId: admin,
      status: "active",
      createdAt: 1,
      updatedAt: 1,
      grantedAt: 1,
      grantReason: "test",
    });
    await ctx.db.insert("groupMembers", {
      groupId: group,
      userId: "target",
      role: "member",
      createdAt: 1,
      updatedAt: 1,
    });
    if (owner) {
      await ctx.db.insert("groupMembers", {
        groupId: group,
        userId: "existing-owner",
        role: "owner",
        createdAt: 1,
        updatedAt: 1,
      });
    }
    return { admin, target, group };
  });
}

describe("system admin ownerless group recovery", () => {
  it.each([
    ["", false],
    ["   ", false],
    [`  ${"a".repeat(500)}  `, true],
    [`  ${"a".repeat(501)}  `, false],
  ])("理由の境界をサーバーで検証する", async (reason, valid) => {
    const t = convexTest(schema, convexTestModules);
    const fixture = await seed(t);
    const operation = t
      .withIdentity(identity("admin"))
      .mutation(internal.systemAdminOwnerlessGroupRecovery.recoverOwnerlessGroup, {
        groupId: fixture.group,
        targetUserId: fixture.target,
        reason,
      });
    if (valid) {
      await operation;
      const audit = await t.run((ctx) => ctx.db.query("systemAdminAuditLogs").take(10));
      expect(audit[0]?.reason).toBe("a".repeat(500));
    } else {
      await expect(operation).rejects.toThrow("理由は1〜500文字で入力してください");
      const audit = await t.run((ctx) => ctx.db.query("systemAdminAuditLogs").take(10));
      expect(audit).toEqual([]);
    }
  });
  it("owner 0の既存memberをownerへ昇格し、監査と通知を記録する", async () => {
    const t = convexTest(schema, convexTestModules);
    const fixture = await seed(t);
    await t
      .withIdentity(identity("admin"))
      .mutation(internal.systemAdminOwnerlessGroupRecovery.recoverOwnerlessGroup, {
        groupId: fixture.group,
        targetUserId: fixture.target,
        reason: "緊急復旧",
      });
    const state = await t.run(async (ctx) => ({
      membership: await ctx.db
        .query("groupMembers")
        .withIndex("by_group_id_and_user_id", (q) =>
          q.eq("groupId", fixture.group).eq("userId", "target"),
        )
        .unique(),
      audit: await ctx.db.query("systemAdminAuditLogs").take(10),
      notifications: await ctx.db.query("systemAdminNotifications").take(10),
    }));
    expect(state.membership?.role).toBe("owner");
    expect(state.audit[0]).toMatchObject({
      action: "system_admin_ownerless_group_recovered",
      beforeOwnerCount: 0,
      afterOwnerCount: 1,
      targetUserId: fixture.target,
      reason: "緊急復旧",
    });
    expect(state.notifications).toHaveLength(2);
  });

  it("退会処理中ユーザーの復旧を拒否し、role・監査・通知を変えない", async () => {
    const t = convexTest(schema, convexTestModules);
    const fixture = await seed(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("accountDeletionRequests", {
        userId: "target",
        clerkUserId: "target",
        status: "requested",
        leftGroupCount: 0,
        deletedGroupCount: 0,
        attemptCount: 0,
        maxAttempts: 3,
        createdAt: 1,
        updatedAt: 1,
      });
    });
    const snapshot = async () =>
      await t.run(async (ctx) => ({
        membership: await ctx.db
          .query("groupMembers")
          .withIndex("by_group_id_and_user_id", (q) =>
            q.eq("groupId", fixture.group).eq("userId", "target"),
          )
          .unique(),
        audit: await ctx.db.query("systemAdminAuditLogs").take(10),
        notifications: await ctx.db.query("systemAdminNotifications").take(10),
      }));
    const before = await snapshot();

    await expect(
      t
        .withIdentity(identity("admin"))
        .mutation(internal.systemAdminOwnerlessGroupRecovery.recoverOwnerlessGroup, {
          groupId: fixture.group,
          targetUserId: fixture.target,
          reason: "復旧",
        }),
    ).rejects.toThrow("アカウント削除処理中のため、この操作はできません");

    const after = await snapshot();
    expect(after).toEqual(before);
    expect(after.membership?.role).toBe("member");
    expect(after.audit).toEqual([]);
    expect(after.notifications).toEqual([]);
  });

  it("ownerが存在する場合は通常操作へ誘導して拒否する", async () => {
    const t = convexTest(schema, convexTestModules);
    const fixture = await seed(t, true);
    await expect(
      t
        .withIdentity(identity("admin"))
        .mutation(internal.systemAdminOwnerlessGroupRecovery.recoverOwnerlessGroup, {
          groupId: fixture.group,
          targetUserId: fixture.target,
          reason: "復旧",
        }),
    ).rejects.toThrow("ownerが存在するグループは通常のowner操作を使ってください");
  });

  it("memberでない対象と認証なしを拒否する", async () => {
    const t = convexTest(schema, convexTestModules);
    const fixture = await seed(t);
    const other = await t.run(async (ctx) =>
      ctx.db.insert("users", {
        userId: "other",
        displayName: "別ユーザー",
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    await expect(
      t
        .withIdentity(identity("admin"))
        .mutation(internal.systemAdminOwnerlessGroupRecovery.recoverOwnerlessGroup, {
          groupId: fixture.group,
          targetUserId: other,
          reason: "復旧",
        }),
    ).rejects.toThrow("対象ユーザーは既存memberではありません");
    await expect(
      t.mutation(internal.systemAdminOwnerlessGroupRecovery.recoverOwnerlessGroup, {
        groupId: fixture.group,
        targetUserId: fixture.target,
        reason: "復旧",
      }),
    ).rejects.toThrow("システム管理者権限が必要です");
  });

  it.each(["archived", "deleting", "deleted"] as const)(
    "%s のgroupではowner不在でも復旧を拒否し、role・監査・通知を変えない",
    async (status) => {
      const t = convexTest(schema, convexTestModules);
      const fixture = await seed(t);
      await t.run(async (ctx) => ctx.db.patch(fixture.group, { status }));
      const snapshot = async () =>
        await t.run(async (ctx) => ({
          groups: await ctx.db.query("groups").take(10),
          members: await ctx.db
            .query("groupMembers")
            .withIndex("by_group_id", (q) => q.eq("groupId", fixture.group))
            .take(10),
          audit: await ctx.db.query("systemAdminAuditLogs").take(10),
          notifications: await ctx.db.query("systemAdminNotifications").take(10),
        }));
      const before = await snapshot();

      await expect(
        t
          .withIdentity(identity("admin"))
          .mutation(internal.systemAdminOwnerlessGroupRecovery.recoverOwnerlessGroup, {
            groupId: fixture.group,
            targetUserId: fixture.target,
            reason: "復旧",
          }),
      ).rejects.toThrow("削除中・削除済み・アーカイブ済みグループは復旧できません");

      const after = await snapshot();
      expect(after).toEqual(before);
      expect(after.members.map((member) => member.role)).toEqual(["member"]);
      expect(after.audit).toEqual([]);
      expect(after.notifications).toEqual([]);
    },
  );

  it("status を持たないgroupをactiveとして扱い、owner不在の復旧を実行する", async () => {
    const t = convexTest(schema, convexTestModules);
    const fixture = await seed(t);
    await t.run(async (ctx) => ctx.db.patch(fixture.group, { status: undefined }));
    expect((await t.run(async (ctx) => ctx.db.get(fixture.group)))?.status).toBeUndefined();

    await t
      .withIdentity(identity("admin"))
      .mutation(internal.systemAdminOwnerlessGroupRecovery.recoverOwnerlessGroup, {
        groupId: fixture.group,
        targetUserId: fixture.target,
        reason: "status未設定のgroup",
      });

    const state = await t.run(async (ctx) => ({
      members: await ctx.db
        .query("groupMembers")
        .withIndex("by_group_id", (q) => q.eq("groupId", fixture.group))
        .take(10),
      audit: await ctx.db.query("systemAdminAuditLogs").take(10),
    }));
    expect(state.members.map((member) => member.role)).toEqual(["owner"]);
    expect(state.audit).toHaveLength(1);
    expect(state.audit[0]).toMatchObject({ result: "success", reason: "status未設定のgroup" });
  });
});
