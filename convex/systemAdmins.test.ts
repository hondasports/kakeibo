// @vitest-environment edge-runtime

import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { SystemAdminStatus } from "../lib/domain/systemAdmin/systemAdminStore";
import schema from "./schema";
import { convexTestModules } from "./test.setup";
import { createClerkTestIdentityWithEmail as identity } from "./testUtils/common";

async function seedUsers(t: ReturnType<typeof convexTest>, ids: string[]) {
  return t.run(async (ctx) => {
    const result: Record<string, Id<"users">> = {};
    for (const userId of ids) {
      result[userId] = await ctx.db.insert("users", {
        userId,
        displayName: userId,
        email: `${userId}@example.test`,
        createdAt: 1,
        updatedAt: 1,
      });
    }
    return result;
  });
}

async function addAdmin(
  t: ReturnType<typeof convexTest>,
  userId: Id<"users">,
  status: SystemAdminStatus = "active",
) {
  return t.run(async (ctx) =>
    ctx.db.insert("systemAdmins", {
      userId,
      status,
      createdAt: 1,
      updatedAt: 1,
      grantedAt: 1,
      grantReason: "初期管理者",
      ...(status === "revoked"
        ? { revokedAt: 2, revokedByUserId: userId, revokeReason: "テスト" }
        : {}),
    }),
  );
}

async function snapshotAdminState(t: ReturnType<typeof convexTest>) {
  return t.run(async (ctx) => ({
    admins: await ctx.db.query("systemAdmins").collect(),
    audits: await ctx.db.query("systemAdminAuditLogs").collect(),
    notifications: await ctx.db.query("systemAdminNotifications").collect(),
  }));
}

describe("system admin authorization lifecycle", () => {
  // 環境ラベル未設定は fail-closed のため、表示用ラベルを明示して検証する
  beforeEach(() => {
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("APP_DISPLAY_ENV", "development");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("未認証は拒否し、未登録・revokedはcontextを返し管理APIは拒否する", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["revoked"]);
    await addAdmin(t, users.revoked, "revoked");

    await expect(t.query(api.systemAdmins.getMySystemAdminContext, {})).rejects.toThrow(
      "Not authenticated",
    );
    await expect(
      t.withIdentity(identity("unknown")).query(api.systemAdmins.getMySystemAdminContext, {}),
    ).resolves.toMatchObject({
      status: "none",
    });
    await expect(
      t.withIdentity(identity("unknown")).query(api.systemAdmins.listSystemAdmins, {
        paginationOpts: { numItems: 10, cursor: null },
      }),
    ).rejects.toThrow();
    await expect(
      t.withIdentity(identity("revoked")).query(api.systemAdmins.listSystemAdmins, {
        paginationOpts: { numItems: 10, cursor: null },
      }),
    ).rejects.toThrow();
    await expect(
      t.withIdentity(identity("revoked")).query(api.systemAdmins.getMySystemAdminContext, {}),
    ).resolves.toMatchObject({ status: "revoked" });
  });

  it("bootstrapはserver-onlyで初回だけ作成し、監査と通知を残す", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["first"]);
    const original = process.env.APP_DISPLAY_ENV;
    process.env.APP_DISPLAY_ENV = "development";
    try {
      await expect(
        t.mutation(internal.systemAdmins.bootstrapSystemAdmin, {
          targetUserId: users.first,
          reason: "運用担当者を登録",
          expectedEnvironment: "development",
        }),
      ).resolves.toMatchObject({ status: "active" });
      await expect(
        t.mutation(internal.systemAdmins.bootstrapSystemAdmin, {
          targetUserId: users.first,
          reason: "重複",
          expectedEnvironment: "development",
        }),
      ).rejects.toThrow();
    } finally {
      process.env.APP_DISPLAY_ENV = original;
    }
    const state = await t.run(async (ctx) => ({
      admins: await ctx.db.query("systemAdmins").collect(),
      audits: await ctx.db.query("systemAdminAuditLogs").collect(),
      notifications: await ctx.db.query("systemAdminNotifications").collect(),
    }));
    expect(state.admins).toHaveLength(1);
    expect(state.audits).toHaveLength(1);
    expect(state.audits[0]).toMatchObject({
      action: "system_admin_bootstrapped",
      actorType: "system",
      targetDisplayNameSnapshot: "first",
      reason: "運用担当者を登録",
    });
    expect(state.notifications).toHaveLength(1);
    expect(state.notifications[0]?.payloadJson).not.toContain("運用担当者");
  });

  it("grant/regrant、通知dedupe、監査paginationを提供する", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["owner", "target"]);
    await addAdmin(t, users.owner);
    const owner = t.withIdentity(identity("owner"));

    await expect(
      owner.mutation(internal.systemAdmins.grantSystemAdmin, {
        targetUserId: users.target,
        reason: "運用を委任",
      }),
    ).resolves.toMatchObject({ status: "active", regranted: false });
    await expect(
      owner.mutation(internal.systemAdmins.grantSystemAdmin, {
        targetUserId: users.target,
        reason: "二重付与",
      }),
    ).rejects.toThrow();

    await owner.mutation(internal.systemAdmins.revokeSystemAdmin, {
      targetUserId: users.target,
      reason: "一時停止",
    });
    await owner.mutation(internal.systemAdmins.grantSystemAdmin, {
      targetUserId: users.target,
      reason: "復帰",
    });
    const page = await owner.query(api.systemAdmins.listSystemAdminAuditLogs, {
      paginationOpts: { numItems: 2, cursor: null },
    });
    expect(page.page).toHaveLength(2);
    expect(page.continueCursor).toBeTruthy();
    const state = await t.run(async (ctx) => ({
      admins: await ctx.db.query("systemAdmins").collect(),
      notifications: await ctx.db.query("systemAdminNotifications").collect(),
    }));
    expect(state.admins.find((admin) => admin.userId === users.target)?.status).toBe("active");
    expect(new Set(state.notifications.map((notification) => notification.dedupeKey)).size).toBe(
      state.notifications.length,
    );
    expect(state.notifications.length).toBeGreaterThanOrEqual(4);
  });

  it("管理者一覧はactiveを初期表示し、対象ユーザーの表示情報を返す", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["owner", "target", "other", "revoked"]);
    await addAdmin(t, users.owner);
    await addAdmin(t, users.other);
    await addAdmin(t, users.revoked, "revoked");
    const owner = t.withIdentity(identity("owner"));

    const defaultPage = await owner.query(api.systemAdmins.listSystemAdmins, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(defaultPage.page).toHaveLength(2);
    expect(defaultPage.hasAnotherActiveAdmin).toBe(true);
    expect(defaultPage.page.find((item) => item.targetUserId === users.owner)).toMatchObject({
      status: "active",
      targetUserId: users.owner,
      email: "owner@example.test",
      isSelf: true,
    });
    expect(defaultPage.page.find((item) => item.targetUserId === users.other)).toMatchObject({
      status: "active",
      isSelf: false,
    });

    const revokedPage = await owner.query(api.systemAdmins.listSystemAdmins, {
      paginationOpts: { numItems: 10, cursor: null },
      status: "revoked",
    });
    expect(revokedPage.page).toHaveLength(1);
    expect(revokedPage.page[0]).toMatchObject({ status: "revoked", targetUserId: users.revoked });
  });

  it("監査ログは期間・action・actor・targetをserver-sideで絞り込む", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["owner", "target", "other"]);
    await addAdmin(t, users.owner);
    await addAdmin(t, users.other);
    const owner = t.withIdentity(identity("owner"));
    const other = t.withIdentity(identity("other"));

    await owner.mutation(internal.systemAdmins.grantSystemAdmin, {
      targetUserId: users.target,
      reason: "委任",
    });
    await other.mutation(internal.systemAdmins.revokeSystemAdmin, {
      targetUserId: users.target,
      reason: "停止",
    });

    const all = await owner.query(api.systemAdmins.listSystemAdminAuditLogs, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    const grant = all.page.find((log) => log.action === "system_admin_granted");
    const revoke = all.page.find((log) => log.action === "system_admin_revoked");
    expect(grant).toBeDefined();
    expect(revoke).toBeDefined();
    expect(grant).toMatchObject({
      result: "success",
      actorUserId: users.owner,
      targetUserId: users.target,
    });

    await expect(
      owner.query(api.systemAdmins.listSystemAdminAuditLogs, {
        paginationOpts: { numItems: 10, cursor: null },
        action: "system_admin_granted",
        actorUserId: users.owner,
        targetUserId: users.target,
        from: grant?.createdAt,
        to: grant?.createdAt,
      }),
    ).resolves.toMatchObject({
      page: [expect.objectContaining({ action: "system_admin_granted" })],
    });
    const actionOnly = await owner.query(api.systemAdmins.listSystemAdminAuditLogs, {
      paginationOpts: { numItems: 10, cursor: null },
      action: "system_admin_granted",
    });
    expect(actionOnly.page.every((log) => log.action === "system_admin_granted")).toBe(true);
    const actorOnly = await owner.query(api.systemAdmins.listSystemAdminAuditLogs, {
      paginationOpts: { numItems: 10, cursor: null },
      actorUserId: users.owner,
    });
    expect(actorOnly.page.every((log) => log.actorUserId === users.owner)).toBe(true);
    const targetOnly = await owner.query(api.systemAdmins.listSystemAdminAuditLogs, {
      paginationOpts: { numItems: 10, cursor: null },
      targetUserId: users.target,
    });
    expect(targetOnly.page.every((log) => log.targetUserId === users.target)).toBe(true);
    const actionActor = await owner.query(api.systemAdmins.listSystemAdminAuditLogs, {
      paginationOpts: { numItems: 10, cursor: null },
      action: "system_admin_granted",
      actorUserId: users.owner,
    });
    expect(actionActor.page).toHaveLength(1);
    const actionTarget = await owner.query(api.systemAdmins.listSystemAdminAuditLogs, {
      paginationOpts: { numItems: 10, cursor: null },
      action: "system_admin_granted",
      targetUserId: users.target,
    });
    expect(actionTarget.page).toHaveLength(1);
    const actorTarget = await owner.query(api.systemAdmins.listSystemAdminAuditLogs, {
      paginationOpts: { numItems: 10, cursor: null },
      actorUserId: users.other,
      targetUserId: users.target,
    });
    expect(actorTarget.page).toHaveLength(1);
    expect(actorTarget.page[0]).toMatchObject({ action: "system_admin_revoked" });
  });

  it("自分自身への付与を拒否し、管理者・監査・通知を変えない", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["owner"]);
    await addAdmin(t, users.owner);
    const before = await snapshotAdminState(t);

    await expect(
      t.withIdentity(identity("owner")).mutation(internal.systemAdmins.grantSystemAdmin, {
        targetUserId: users.owner,
        reason: "自己付与",
      }),
    ).rejects.toThrow("自分自身は操作できません");

    expect(await snapshotAdminState(t)).toEqual(before);
  });

  it("管理者が2人いても自分自身は剥奪できず、管理者・監査・通知を変えない", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["owner", "other"]);
    await addAdmin(t, users.owner);
    await addAdmin(t, users.other);
    const before = await snapshotAdminState(t);

    await expect(
      t.withIdentity(identity("owner")).mutation(internal.systemAdmins.revokeSystemAdmin, {
        targetUserId: users.owner,
        reason: "自己剥奪",
      }),
    ).rejects.toThrow("自分自身は操作できません");

    const after = await snapshotAdminState(t);
    expect(after).toEqual(before);
    expect(after.admins.map((admin) => admin.status)).toEqual(["active", "active"]);
  });

  it("管理者が1人だけのときも自分自身の剥奪を拒否する", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["owner"]);
    await addAdmin(t, users.owner);
    const before = await snapshotAdminState(t);

    await expect(
      t.withIdentity(identity("owner")).mutation(internal.systemAdmins.revokeSystemAdmin, {
        targetUserId: users.owner,
        reason: "自己剥奪",
      }),
    ).rejects.toThrow("自分自身は操作できません");

    expect(await snapshotAdminState(t)).toEqual(before);
  });

  it.each([
    ["空白だけ", " "],
    ["501文字", "x".repeat(501)],
  ])("付与の理由が%sなら拒否し、管理者・監査・通知を変えない", async (_label, reason) => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["owner", "other"]);
    await addAdmin(t, users.owner);
    const before = await snapshotAdminState(t);

    await expect(
      t.withIdentity(identity("owner")).mutation(internal.systemAdmins.grantSystemAdmin, {
        targetUserId: users.other,
        reason,
      }),
    ).rejects.toThrow("理由は1〜500文字で入力してください");

    expect(await snapshotAdminState(t)).toEqual(before);
  });

  it("active管理者ではない対象の剥奪と、存在しない利用者への付与を拒否する", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["owner", "other", "deleted"]);
    await addAdmin(t, users.owner);
    await t.run(async (ctx) => ctx.db.delete(users.deleted));
    const before = await snapshotAdminState(t);
    const owner = t.withIdentity(identity("owner"));

    await expect(
      owner.mutation(internal.systemAdmins.revokeSystemAdmin, {
        targetUserId: users.other,
        reason: "対象外",
      }),
    ).rejects.toThrow("対象はactive管理者ではありません");
    await expect(
      owner.mutation(internal.systemAdmins.grantSystemAdmin, {
        targetUserId: users.deleted,
        reason: "対象外",
      }),
    ).rejects.toThrow("対象ユーザーが存在しません");

    expect(await snapshotAdminState(t)).toEqual(before);
  });

  it("active管理者が存在する間はrecoverを拒否し、管理者・監査・通知を変えない", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["owner", "other"]);
    await addAdmin(t, users.owner);
    const before = await snapshotAdminState(t);

    await expect(
      t.mutation(internal.systemAdmins.recoverSystemAdmin, {
        targetUserId: users.other,
        reason: "緊急復旧",
        expectedEnvironment: "development",
      }),
    ).rejects.toThrow("active管理者が存在するため復旧できません");

    const after = await snapshotAdminState(t);
    expect(after).toEqual(before);
    expect(after.admins.map((admin) => admin.userId)).toEqual([users.owner]);
  });

  it("active管理者が不在ならrecoverで復旧し、監査と通知を残す", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["owner", "other"]);
    await addAdmin(t, users.owner, "revoked");

    await expect(
      t.mutation(internal.systemAdmins.recoverSystemAdmin, {
        targetUserId: users.other,
        reason: "緊急復旧",
        expectedEnvironment: "development",
      }),
    ).resolves.toMatchObject({ status: "active" });

    const state = await snapshotAdminState(t);
    expect(state.admins.find((admin) => admin.userId === users.other)?.status).toBe("active");
    expect(state.audits).toHaveLength(1);
    expect(state.audits[0]).toMatchObject({
      action: "system_admin_recovered",
      targetUserId: users.other,
      reason: "緊急復旧",
    });
    expect(state.notifications.length).toBeGreaterThan(0);
  });

  it("bootstrap/recoverは環境ラベル不一致を変更前に拒否する", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["first"]);
    const original = process.env.APP_DISPLAY_ENV;
    process.env.APP_DISPLAY_ENV = "development";
    try {
      await expect(
        t.mutation(internal.systemAdmins.bootstrapSystemAdmin, {
          targetUserId: users.first,
          reason: "環境不一致",
          expectedEnvironment: "production",
        }),
      ).rejects.toThrow();
    } finally {
      process.env.APP_DISPLAY_ENV = original;
    }
    await expect(
      t.run(async (ctx) => ctx.db.query("systemAdmins").collect()),
    ).resolves.toHaveLength(0);
  });
});

describe("listSystemAdminAuditLogs: groupRelation", () => {
  // groupId の関係の種類ごとに専用 index で絞り込む。acceptance: #1507
  it("direct/source/target の関係ごとに別グループの行を混ぜずに絞り込む", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["owner", "actor"]);
    await addAdmin(t, users.owner);
    const owner = t.withIdentity(identity("owner"));
    const [groupA, groupB] = await t.run(async (ctx) => {
      const a = await ctx.db.insert("groups", {
        name: "グループA",
        status: "active",
        createdAt: 1,
        updatedAt: 1,
      });
      const b = await ctx.db.insert("groups", {
        name: "グループB",
        status: "active",
        createdAt: 1,
        updatedAt: 1,
      });
      return [a, b];
    });
    await t.run(async (ctx) => {
      const base = {
        actorType: "system_admin" as const,
        actorUserId: users.actor,
        targetKind: "user" as const,
        result: "success" as const,
      };
      // 対象がグループAそのもの（direct）
      await ctx.db.insert("systemAdminAuditLogs", {
        ...base,
        action: "system_admin_group_deletion_resumed",
        targetKind: "group",
        targetId: groupA,
        reason: "direct-A",
        createdAt: 10,
      });
      // 移動元がグループA（source）
      await ctx.db.insert("systemAdminAuditLogs", {
        ...base,
        action: "system_admin_membership_transferred",
        targetUserId: users.actor,
        sourceGroupId: groupA,
        targetGroupId: groupB,
        reason: "source-A",
        createdAt: 20,
      });
      // 移動先がグループA（target）
      await ctx.db.insert("systemAdminAuditLogs", {
        ...base,
        action: "system_admin_membership_transferred",
        targetUserId: users.actor,
        sourceGroupId: groupB,
        targetGroupId: groupA,
        reason: "target-A",
        createdAt: 30,
      });
      // どの関係でもグループAに紐付かない行
      await ctx.db.insert("systemAdminAuditLogs", {
        ...base,
        action: "system_admin_group_deletion_resumed",
        targetKind: "group",
        targetId: groupB,
        reason: "unrelated-B",
        createdAt: 40,
      });
    });

    const list = (groupRelation?: "direct" | "source" | "target", action?: string) =>
      owner.query(api.systemAdmins.listSystemAdminAuditLogs, {
        paginationOpts: { numItems: 10, cursor: null },
        groupId: groupA,
        groupRelation,
        action: action as never,
      });

    const direct = await list("direct");
    expect(direct.page.map((log) => log.reason)).toEqual(["direct-A"]);

    const source = await list("source");
    expect(source.page.map((log) => log.reason)).toEqual(["source-A"]);

    const target = await list("target");
    expect(target.page.map((log) => log.reason)).toEqual(["target-A"]);

    // groupRelation 未指定は direct と同じ
    const defaulted = await list(undefined);
    expect(defaulted.page.map((log) => log.reason)).toEqual(["direct-A"]);
  });

  it("groupId と action・actor・targetUserId を組み合わせて絞り込む", async () => {
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["owner", "actorA", "actorB", "targetUser"]);
    await addAdmin(t, users.owner);
    const owner = t.withIdentity(identity("owner"));
    const groupA = await t.run(async (ctx) =>
      ctx.db.insert("groups", {
        name: "グループA",
        status: "active",
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    await t.run(async (ctx) => {
      const base = {
        actorType: "system_admin" as const,
        targetKind: "user" as const,
        result: "success" as const,
      };
      await ctx.db.insert("systemAdminAuditLogs", {
        ...base,
        action: "system_admin_membership_transferred",
        actorUserId: users.actorA,
        targetUserId: users.targetUser,
        sourceGroupId: groupA,
        reason: "actorA-target",
        createdAt: 10,
      });
      await ctx.db.insert("systemAdminAuditLogs", {
        ...base,
        action: "system_admin_membership_transferred",
        actorUserId: users.actorB,
        targetUserId: users.targetUser,
        sourceGroupId: groupA,
        reason: "actorB-target",
        createdAt: 20,
      });
      await ctx.db.insert("systemAdminAuditLogs", {
        ...base,
        action: "system_admin_group_role_changed",
        actorUserId: users.actorA,
        targetUserId: users.actorB,
        sourceGroupId: groupA,
        reason: "actorA-other-action",
        createdAt: 30,
      });
    });

    const scoped = await owner.query(api.systemAdmins.listSystemAdminAuditLogs, {
      paginationOpts: { numItems: 10, cursor: null },
      groupId: groupA,
      groupRelation: "source",
      action: "system_admin_membership_transferred",
      actorUserId: users.actorA,
      targetUserId: users.targetUser,
    });
    expect(scoped.page.map((log) => log.reason)).toEqual(["actorA-target"]);
  });
});

describe("環境ラベルは APP_DISPLAY_ENV から解決する", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("APP_ENV が development でも APP_DISPLAY_ENV=preview なら preview と表示する", async () => {
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("APP_DISPLAY_ENV", "preview");
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["admin"]);
    await addAdmin(t, users.admin, "active");

    await expect(
      t.withIdentity(identity("admin")).query(api.systemAdmins.getMySystemAdminContext, {}),
    ).resolves.toMatchObject({ status: "active", environment: "preview" });
  });

  it("bootstrap の expectedEnvironment 照合も APP_DISPLAY_ENV を使う", async () => {
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("APP_DISPLAY_ENV", "preview");
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["first"]);

    await expect(
      t.mutation(internal.systemAdmins.bootstrapSystemAdmin, {
        targetUserId: users.first,
        reason: "preview環境の初期管理者",
        expectedEnvironment: "preview",
      }),
    ).resolves.toMatchObject({ status: "active" });
  });

  it("APP_DISPLAY_ENV 未設定・未知値は development にフォールバックせず拒否する", async () => {
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("APP_DISPLAY_ENV", "");
    const t = convexTest(schema, convexTestModules);
    const users = await seedUsers(t, ["admin"]);
    await addAdmin(t, users.admin, "active");

    await expect(
      t.withIdentity(identity("admin")).query(api.systemAdmins.getMySystemAdminContext, {}),
    ).rejects.toThrow("不明な環境");
  });
});
