// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexTestModules } from "./test.setup";
import { zeroDeletedCounts } from "./groups/groupDeletion.test.fixtures";
import { SYSTEM_ADMIN_REAUTHENTICATION_FAILED_CODE } from "../lib/domain/systemAdmin/reverification";

vi.mock("../lib/convex/auth/clerkSessionTokenVerifier", () => ({
  createClerkSessionTokenVerifier: () => ({
    async verify(sessionToken: string) {
      const now = Math.floor(Date.now() / 1000);
      if (sessionToken === "invalid-session") return { kind: "invalid" };
      if (sessionToken !== "valid-session" && sessionToken !== "stale-session") {
        return { kind: "invalid" };
      }
      return {
        kind: "verified",
        claims: {
          iss: "https://issuer.example",
          sub: "clerk-admin",
          sid: "session-id",
          iat: now,
          fva: sessionToken === "valid-session" ? [0, -1] : [10, -1],
        },
      };
    },
  }),
}));

const identity = (userId: string) => ({
  tokenIdentifier: userId,
  subject: `clerk-${userId}`,
  issuer: "https://issuer.example",
});
const HINT = {
  clerk_error: {
    type: "forbidden",
    reason: "reverification-error",
    metadata: { reverification: "strict" },
  },
};

async function seed(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => {
    const users: Record<string, string> = {};
    for (const userId of [
      "admin",
      "grant-target",
      "revoke-target",
      "member-target",
      "owner",
      "recovery-target",
    ]) {
      users[userId] = await ctx.db.insert("users", {
        userId,
        displayName: userId,
        email: `${userId}@example.test`,
        createdAt: 1,
        updatedAt: 1,
      });
    }
    for (const userId of ["admin", "revoke-target"]) {
      await ctx.db.insert("systemAdmins", {
        userId: users[userId] as never,
        status: "active",
        createdAt: 1,
        updatedAt: 1,
        grantedAt: 1,
        grantReason: "test",
      });
    }
    const groupA = await ctx.db.insert("groups", {
      name: "A",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    const groupB = await ctx.db.insert("groups", {
      name: "B",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    const ownerlessGroup = await ctx.db.insert("groups", {
      name: "ownerless",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    const deletingGroup = await ctx.db.insert("groups", {
      name: "deleting",
      status: "deleting",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("groupMembers", {
      groupId: groupA,
      userId: "owner",
      role: "owner",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("groupMembers", {
      groupId: groupA,
      userId: "member-target",
      role: "member",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("groupMembers", {
      groupId: ownerlessGroup,
      userId: "recovery-target",
      role: "member",
      createdAt: 1,
      updatedAt: 1,
    });
    const jobId = await ctx.db.insert("groupDeletionJobs", {
      targetGroupIdSnapshot: deletingGroup,
      targetGroupNameSnapshot: "deleting",
      source: "owner",
      status: "failed",
      stage: "categories",
      isActive: false,
      attemptCount: 6,
      maxAttempts: 6,
      deletedCounts: zeroDeletedCounts(),
      createdAt: 1,
      updatedAt: 1,
    });
    const invitationId = await ctx.db.insert("groupInvitations", {
      groupId: groupA,
      email: "pending@example.test",
      token: "pending-token",
      status: "pending",
      invitedByUserId: "owner",
      createdAt: 1,
      updatedAt: 1,
    });
    return { users, groupA, groupB, ownerlessGroup, jobId, invitationId };
  });
}

type Fixture = Awaited<ReturnType<typeof seed>>;

function writeCalls(f: Fixture, sessionToken: string) {
  return [
    [
      api.systemAdminWriteActions.grantSystemAdmin,
      { targetUserId: f.users["grant-target"], reason: "付与", sessionToken },
    ],
    [
      api.systemAdminWriteActions.revokeSystemAdmin,
      { targetUserId: f.users["revoke-target"], reason: "剥奪", sessionToken },
    ],
    [
      api.systemAdminWriteActions.systemAdminMembershipOperation,
      {
        targetUserId: f.users["grant-target"],
        operation: "add",
        targetGroupId: f.groupB,
        reason: "追加",
        sessionToken,
      },
    ],
    [
      api.systemAdminWriteActions.systemAdminRoleOperation,
      {
        operation: "change_role",
        groupId: f.groupA,
        targetUserId: f.users["member-target"],
        newRole: "owner",
        reason: "role",
        sessionToken,
      },
    ],
    [
      api.systemAdminWriteActions.recoverOwnerlessGroup,
      {
        groupId: f.ownerlessGroup,
        targetUserId: f.users["recovery-target"],
        reason: "復旧",
        sessionToken,
      },
    ],
    [
      api.systemAdminWriteActions.resumeGroupDeletion,
      { jobId: f.jobId, reason: "再開", sessionToken },
    ],
    [
      api.systemAdminWriteActions.updateNotificationSetting,
      { type: "ai_review_required", channel: "line", enabled: true, reason: "通知", sessionToken },
    ],
    [
      api.systemAdminPendingInvitationAction.systemAdminPendingInvitationRevoke,
      { groupId: f.groupA, invitationId: f.invitationId, reason: "取消", sessionToken },
    ],
  ] as const;
}

function serviceInvitationWriteCalls(sessionToken: string) {
  return [
    [
      api.systemAdminInvitationAction.systemAdminServiceInvitationSend,
      {
        email: "new@example.test",
        reason: "招待",
        redirectUrl: "https://app.example.test/invitations/accept",
        sessionToken,
      },
    ],
    [
      api.systemAdminInvitationAction.systemAdminServiceInvitationRevoke,
      { invitationId: "inv_1", reason: "取消", sessionToken },
    ],
    [
      api.systemAdminInvitationAction.systemAdminServiceInvitationResend,
      {
        invitationId: "inv_1",
        reason: "再送",
        redirectUrl: "https://app.example.test/invitations/accept",
        sessionToken,
      },
    ],
  ] as const;
}

function allReverifiedWriteCalls(f: Fixture, sessionToken: string) {
  return [...writeCalls(f, sessionToken), ...serviceInvitationWriteCalls(sessionToken)];
}

async function writeState(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => ({
    admins: await ctx.db.query("systemAdmins").collect(),
    members: await ctx.db.query("groupMembers").collect(),
    jobs: await ctx.db.query("groupDeletionJobs").collect(),
    emailJobs: await ctx.db.query("transactionalEmailJobs").collect(),
    settings: await ctx.db.query("notificationSettings").collect(),
    invitations: await ctx.db.query("groupInvitations").collect(),
    audits: await ctx.db.query("systemAdminAuditLogs").collect(),
  }));
}

describe("system admin write actions reverification", () => {
  beforeEach(() => {
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("APP_DISPLAY_ENV", "development");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("strict不足のとき各操作はhintを返し、状態変更と監査を行わない", async () => {
    for (const seedRun of [0]) {
      void seedRun;
      const t = convexTest(schema, convexTestModules);
      const f = await seed(t);
      const before = await writeState(t);
      for (const [ref, args] of writeCalls(f, "stale-session")) {
        await expect(
          t.withIdentity(identity("admin")).action(ref as never, args as never),
        ).resolves.toEqual(HINT);
      }
      expect(await writeState(t)).toEqual(before);
    }
  });

  it("検証不能tokenは詳細なしのConvexErrorで拒否し、状態変更と監査を行わない", async () => {
    const t = convexTest(schema, convexTestModules);
    const f = await seed(t);
    const before = await writeState(t);
    const calls = allReverifiedWriteCalls(f, "invalid-session");
    expect(calls).toHaveLength(11);
    for (const [ref, args] of calls) {
      let thrown: unknown;
      try {
        await t.withIdentity(identity("admin")).action(ref as never, args as never);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(ConvexError);
      expect((thrown as ConvexError<{ code: string }>).data).toEqual({
        code: SYSTEM_ADMIN_REAUTHENTICATION_FAILED_CODE,
      });
      expect(String(thrown)).not.toContain("invalid-session");
    }
    expect(await writeState(t)).toEqual(before);
  });

  it("strict充足なら各公開actionがinternal mutationへ接続し、状態変更と監査を実行する", async () => {
    const t = convexTest(schema, convexTestModules);
    const f = await seed(t);
    const admin = t.withIdentity(identity("admin"));
    for (const [ref, args] of writeCalls(f, "valid-session")) {
      const result = await admin.action(ref as never, args as never);
      expect(result).not.toEqual(HINT);
    }

    const state = await writeState(t);
    expect(
      state.admins.some((row) => row.userId === f.users["grant-target"] && row.status === "active"),
    ).toBe(true);
    expect(
      state.admins.some(
        (row) => row.userId === f.users["revoke-target"] && row.status === "revoked",
      ),
    ).toBe(true);
    expect(
      state.members.some((row) => row.groupId === f.groupB && row.userId === "grant-target"),
    ).toBe(true);
    expect(
      state.members.some(
        (row) => row.groupId === f.groupA && row.userId === "member-target" && row.role === "owner",
      ),
    ).toBe(true);
    expect(
      state.members.some(
        (row) =>
          row.groupId === f.ownerlessGroup &&
          row.userId === "recovery-target" &&
          row.role === "owner",
      ),
    ).toBe(true);
    expect(["requested", "completed"]).toContain(state.jobs[0]?.status);
    expect(state.jobs[0]?.attemptCount).toBe(0);
    expect(state.settings[0]).toMatchObject({
      type: "ai_review_required",
      channel: "line",
      enabled: true,
    });
    expect(state.invitations[0]?.status).toBe("revoked");
    expect(state.audits.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        "system_admin_granted",
        "system_admin_revoked",
        "system_admin_membership_added",
        "system_admin_group_role_changed",
        "system_admin_ownerless_group_recovered",
        "system_admin_group_deletion_resumed",
        "system_admin_notification_setting_changed",
        "system_admin_group_invitation_revoked",
      ]),
    );
  });
});
