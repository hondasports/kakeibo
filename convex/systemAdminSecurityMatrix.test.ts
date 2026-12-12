// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { convexTestModules } from "./test.setup";

type RegisteredFunction = {
  isPublic: boolean;
  isMutation?: boolean;
  isQuery?: boolean;
  exportArgs: () => string;
};

function isRegisteredFunction(value: unknown): value is RegisteredFunction {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as { exportArgs?: unknown }).exportArgs === "function"
  );
}

const REVERIFIED_SYSTEM_ADMIN_WRITE_ENDPOINTS = [
  "systemAdminWriteActions:grantSystemAdmin",
  "systemAdminWriteActions:revokeSystemAdmin",
  "systemAdminWriteActions:systemAdminMembershipOperation",
  "systemAdminWriteActions:systemAdminRoleOperation",
  "systemAdminWriteActions:recoverOwnerlessGroup",
  "systemAdminWriteActions:resumeGroupDeletion",
  "systemAdminWriteActions:updateNotificationSetting",
  "systemAdminPendingInvitationAction:systemAdminPendingInvitationRevoke",
  "systemAdminInvitationAction:systemAdminServiceInvitationSend",
  "systemAdminInvitationAction:systemAdminServiceInvitationRevoke",
  "systemAdminInvitationAction:systemAdminServiceInvitationResend",
] as const;

const READ_ONLY_SYSTEM_ADMIN_ENDPOINTS = [
  "systemAdmins:getMySystemAdminContext",
  "systemAdmins:listSystemAdmins",
  "systemAdmins:listSystemAdminAuditLogs",
  "systemAdminGroupDeletion:listGroupDeletionJobs",
  "systemAdminSearch:searchUsers",
  "systemAdminSearch:searchGroups",
  "systemAdminSearch:getUserDetail",
  "systemAdminSearch:getGroupDetail",
  "systemAdminInvitationAction:systemAdminServiceInvitationList",
  "notificationSettings:getNotificationSettings",
] as const;

async function listSystemAdminPublicFunctions() {
  const rows: { endpoint: string; kind: "query" | "mutation" | "action" }[] = [];
  for (const [moduleFile, load] of Object.entries(convexTestModules)) {
    const modulePath = moduleFile.replace(/^\.\//, "").replace(/\.ts$/, "");
    const isSystemAdminModule =
      modulePath.startsWith("systemAdmin") || modulePath === "notificationSettings";
    if (
      !isSystemAdminModule ||
      moduleFile.endsWith(".test.ts") ||
      moduleFile.endsWith("test.setup.ts")
    )
      continue;
    const mod = (await load()) as Record<string, unknown>;
    for (const [exportName, value] of Object.entries(mod)) {
      if (!isRegisteredFunction(value) || !value.isPublic) continue;
      rows.push({
        endpoint: `${modulePath}:${exportName}`,
        kind: value.isMutation ? "mutation" : value.isQuery ? "query" : "action",
      });
    }
  }
  return rows.sort((a, b) => a.endpoint.localeCompare(b.endpoint));
}

const identity = (userId: string) => ({
  tokenIdentifier: userId,
  subject: `clerk-${userId}`,
  issuer: "https://issuer.example",
  email: `${userId}@example.test`,
});

describe("system admin security matrix", () => {
  it("strict再認証が必要な書き込みは公開actionだけに露出し、状態変更mutationはinternalへ閉じる", async () => {
    const loadModule = async (path: string) => {
      const load = convexTestModules[`./${path}.ts`];
      expect(load, `missing module ${path}`).toBeDefined();
      return (await load()) as Record<string, { isPublic?: boolean }>;
    };
    const internalEntries = [
      ["systemAdmins", "grantSystemAdmin"],
      ["systemAdmins", "revokeSystemAdmin"],
      ["systemAdminMembership", "systemAdminMembershipOperation"],
      ["systemAdminRoleOperations", "systemAdminRoleOperation"],
      ["systemAdminOwnerlessGroupRecovery", "recoverOwnerlessGroup"],
      ["systemAdminGroupDeletion", "resumeGroupDeletion"],
      ["notificationSettings", "updateNotificationSetting"],
    ] as const;
    for (const [modulePath, exportName] of internalEntries) {
      const mod = await loadModule(modulePath);
      expect(mod[exportName], `${modulePath}:${exportName}`).toBeDefined();
      expect(mod[exportName]?.isPublic, `${modulePath}:${exportName} must be internal`).not.toBe(
        true,
      );
    }

    const publicEntries = [
      "grantSystemAdmin",
      "revokeSystemAdmin",
      "systemAdminMembershipOperation",
      "systemAdminRoleOperation",
      "recoverOwnerlessGroup",
      "resumeGroupDeletion",
      "updateNotificationSetting",
    ] as const;
    const writeActions = await loadModule("systemAdminWriteActions");
    for (const exportName of publicEntries) {
      expect(writeActions[exportName]?.isPublic, `systemAdminWriteActions:${exportName}`).toBe(
        true,
      );
    }
  });

  it("管理系モジュールの公開入口は、再認証つき11入口か閲覧許可リストだけに限定する", async () => {
    const rows = await listSystemAdminPublicFunctions();
    const endpoints = rows.map((row) => row.endpoint);

    expect(REVERIFIED_SYSTEM_ADMIN_WRITE_ENDPOINTS).toHaveLength(11);
    for (const endpoint of REVERIFIED_SYSTEM_ADMIN_WRITE_ENDPOINTS) {
      expect(endpoints, `missing reverified endpoint ${endpoint}`).toContain(endpoint);
    }
    const allowed = new Set<string>([
      ...REVERIFIED_SYSTEM_ADMIN_WRITE_ENDPOINTS,
      ...READ_ONLY_SYSTEM_ADMIN_ENDPOINTS,
    ]);
    expect(rows.filter((row) => !allowed.has(row.endpoint))).toEqual([]);
    expect(rows.filter((row) => row.kind === "mutation")).toEqual([]);
  });

  // 環境ラベル未設定は fail-closed のため、明示して検証する
  beforeEach(() => {
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("APP_DISPLAY_ENV", "development");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("管理者本人の所属追加を拒否し、家計集計は通常の所属グループに限定する", async () => {
    const t = convexTest(schema, convexTestModules);
    const ids = await t.run(async (ctx) => {
      const admin = await ctx.db.insert("users", {
        userId: "admin",
        displayName: "管理者",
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
      const groups = [];
      for (const [name, amount] of [
        ["所属先", 100],
        ["別グループ", 200],
      ] as const) {
        const groupId = await ctx.db.insert("groups", {
          name,
          status: "active",
          createdAt: 1,
          updatedAt: 1,
        });
        const categoryId = await ctx.db.insert("categories", {
          groupId,
          name: "食費",
          color: "#000000",
          isActive: true,
          sortOrder: 0,
          createdAt: 1,
          updatedAt: 1,
        });
        await ctx.db.insert("expenseEntries", {
          groupId,
          categoryId,
          date: "2026-10-19",
          amount,
          title: "支出",
          entryType: "expense",
          source: "manual",
          createdAt: 1,
          updatedAt: 1,
        });
        groups.push(groupId);
      }
      return { admin, ownGroup: groups[0], otherGroup: groups[1] };
    });
    const admin = t.withIdentity(identity("admin"));
    const summaryArgs = { weekStartDate: "2026-10-19" };
    await expect(admin.query(api.receipts.summaries.getWeekSummary, summaryArgs)).rejects.toThrow(
      "グループに所属していません",
    );
    await expect(
      admin.mutation(internal.systemAdminMembership.systemAdminMembershipOperation, {
        targetUserId: ids.admin,
        operation: "add",
        targetGroupId: ids.otherGroup,
        reason: "所属を整理",
      }),
    ).rejects.toThrow("自分自身の所属追加・移動・activeグループ設定はできません");
    await expect(admin.query(api.receipts.summaries.getWeekSummary, summaryArgs)).rejects.toThrow(
      "グループに所属していません",
    );

    await t.run(async (ctx) => {
      await ctx.db.insert("groupMembers", {
        groupId: ids.ownGroup,
        userId: "admin",
        role: "member",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.patch(ids.admin, { activeGroupId: ids.ownGroup });
    });
    await expect(
      admin.query(api.receipts.summaries.getWeekSummary, summaryArgs),
    ).resolves.toMatchObject({
      count: 1,
      totalAmountYen: 100,
    });
  });

  it("管理APIのレスポンスと監査allowlistに家計データ・tokenを含めない", async () => {
    const t = convexTest(schema, convexTestModules);
    const ids = await t.run(async (ctx) => {
      const admin = await ctx.db.insert("users", {
        userId: "admin",
        displayName: "管理者",
        createdAt: 1,
        updatedAt: 1,
      });
      const group = await ctx.db.insert("groups", {
        name: "安全確認group",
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
      await ctx.db.insert("groupInvitations", {
        groupId: group,
        email: "invitee@example.test",
        token: "secret-token-value",
        clerkInvitationId: "secret-clerk-invitation",
        status: "pending",
        invitedByUserId: "owner",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("expenseEntries", {
        groupId: group,
        date: "2026-07-18",
        amount: 987654,
        title: "家計の秘密支出",
        memo: "家計memo-secret",
        entryType: "expense",
        source: "manual",
        createdAt: 1,
        updatedAt: 1,
      });
      return { group };
    });

    const admin = t.withIdentity(identity("admin"));
    const detail = await admin.action(api.systemAdminSearch.getGroupDetail, {
      groupId: ids.group,
    });
    expect(detail).toMatchObject({ name: "安全確認group" });
    const serialized = JSON.stringify(detail);
    for (const forbidden of [
      "secret-token-value",
      "secret-clerk-invitation",
      "987654",
      "家計memo-secret",
      "expenseEntries",
      "amount",
      "memo",
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
    expect(Object.keys(detail?.invitations[0] ?? {}).sort()).toEqual(
      ["createdAt", "email", "id", "status", "updatedAt"].sort(),
    );

    const logs = await admin.query(api.systemAdmins.listSystemAdminAuditLogs, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(logs.page[0]).toMatchObject({ action: "system_admin_group_viewed" });
    expect(JSON.stringify(logs)).not.toContain("家計memo-secret");
    expect(JSON.stringify(logs)).not.toContain("secret-token-value");
  });
});
