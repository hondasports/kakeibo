// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { convexTestModules } from "./test.setup";
import { SYSTEM_ADMIN_REAUTHENTICATION_FAILED_CODE } from "../lib/domain/systemAdmin/reverification";

/**
 * 公開 action を、Clerk だけをモックして通しで確かめる（認可・Clerk引数・送信ジョブ・監査・グループ招待の取り消し）。
 * Clerk本物との接続・メール送信は、このテストの範囲外（手動QA）。
 */
const clerk = vi.hoisted(() => ({
  createInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
  getInvitationList: vi.fn(),
}));

vi.mock("../lib/convex/groups/clerkInvitationLib/inviteActions", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../lib/convex/groups/clerkInvitationLib/inviteActions")
  >()),
  getClerkClient: () => ({ invitations: clerk }),
}));

vi.mock("../lib/convex/auth/clerkSessionTokenVerifier", () => ({
  createClerkSessionTokenVerifier: () => ({
    async verify(sessionToken: string) {
      const now = Math.floor(Date.now() / 1000);
      if (sessionToken === "valid-session" || sessionToken === "stale-session") {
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
      }
      return { kind: "invalid" };
    },
  }),
}));

const identity = (userId: string) => ({
  tokenIdentifier: userId,
  subject: `clerk-${userId}`,
  issuer: "https://issuer.example",
});

const REDIRECT = "https://app.example.test/invitations/accept";
const URL_1 = "https://clerk.example/v1/tickets/accept?ticket=secret-ticket";

function clerkInvitation(overrides: Record<string, unknown> = {}) {
  return {
    id: "inv_1",
    emailAddress: "invitee@example.test",
    status: "pending",
    publicMetadata: { source: "system_admin" },
    createdAt: 1_000,
    url: URL_1,
    raw: { expires_at: 9_000 },
    ...overrides,
  };
}

async function seedAdmin(t: ReturnType<typeof convexTest>) {
  await t.run(async (ctx) => {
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
    await ctx.db.insert("users", {
      userId: "member",
      displayName: "一般",
      createdAt: 1,
      updatedAt: 1,
    });
  });
}

describe("system admin service invitation actions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("INVITATION_REDIRECT_ORIGINS", "https://app.example.test");
    clerk.createInvitation.mockReset().mockResolvedValue({ id: "inv_new", url: URL_1 });
    clerk.revokeInvitation.mockReset().mockResolvedValue(undefined);
    clerk.getInvitationList
      .mockReset()
      .mockResolvedValue({ data: [clerkInvitation()], totalCount: 1 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("管理者でない主体は、送信・一覧・取り消し・再送のどれもClerkに触れず拒否される（受入条件8）", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    const calls = [
      [
        api.systemAdminInvitationAction.systemAdminServiceInvitationSend,
        {
          email: "a@example.test",
          reason: "r",
          redirectUrl: REDIRECT,
          sessionToken: "valid-session",
        },
      ],
      [api.systemAdminInvitationAction.systemAdminServiceInvitationList, { limit: 20, offset: 0 }],
      [
        api.systemAdminInvitationAction.systemAdminServiceInvitationRevoke,
        { invitationId: "inv_1", reason: "r", sessionToken: "valid-session" },
      ],
      [
        api.systemAdminInvitationAction.systemAdminServiceInvitationResend,
        {
          invitationId: "inv_1",
          reason: "r",
          sessionToken: "valid-session",
          redirectUrl: REDIRECT,
        },
      ],
    ] as const;

    for (const caller of [undefined, "member", "unknown-user"]) {
      const scoped = caller === undefined ? t : t.withIdentity(identity(caller));
      for (const [ref, args] of calls) {
        await expect(scoped.action(ref as never, args as never)).rejects.toThrow(
          "システム管理者権限が必要です",
        );
      }
    }
    expect(clerk.createInvitation).not.toHaveBeenCalled();
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    expect(clerk.getInvitationList).not.toHaveBeenCalled();
    const stored = await t.run(async (ctx) => ({
      jobs: await ctx.db.query("transactionalEmailJobs").take(5),
      audits: await ctx.db.query("systemAdminAuditLogs").take(5),
    }));
    expect(stored.jobs).toHaveLength(0);
    expect(stored.audits).toHaveLength(0);
  });

  async function disableServiceInvitationEmail(t: ReturnType<typeof convexTest>) {
    await t.run(async (ctx) => {
      const adminUser = await ctx.db
        .query("users")
        .withIndex("by_token_identifier", (q) => q.eq("userId", "admin"))
        .unique();
      await ctx.db.insert("notificationSettings", {
        type: "service_invitation",
        channel: "email",
        enabled: false,
        updatedByUserId: adminUser!._id,
        updatedAt: 1,
      });
    });
  }

  async function seedPendingGroupInvitation(t: ReturnType<typeof convexTest>) {
    return await t.run(async (ctx) => {
      const groupId = await ctx.db.insert("groups", {
        name: "山田家",
        status: "active",
        createdAt: 1,
        updatedAt: 1,
      });
      const invitationId = await ctx.db.insert("groupInvitations", {
        groupId,
        email: "invitee@example.test",
        token: "tok-1",
        status: "pending",
        invitedByUserId: "owner",
        clerkInvitationId: "inv_1",
        createdAt: 1,
        updatedAt: 1,
      });
      return { groupId, invitationId };
    });
  }

  async function invitationWriteState(t: ReturnType<typeof convexTest>) {
    return await t.run(async (ctx) => ({
      jobs: await ctx.db.query("transactionalEmailJobs").collect(),
      audits: await ctx.db.query("systemAdminAuditLogs").collect(),
      groupInvitations: await ctx.db.query("groupInvitations").collect(),
    }));
  }

  function serviceInvitationWriteCalls(sessionToken: string) {
    return [
      [
        "send",
        api.systemAdminInvitationAction.systemAdminServiceInvitationSend,
        {
          email: "new@example.test",
          reason: "招待",
          redirectUrl: REDIRECT,
          sessionToken,
        },
      ],
      [
        "revoke",
        api.systemAdminInvitationAction.systemAdminServiceInvitationRevoke,
        { invitationId: "inv_1", reason: "取消", sessionToken },
      ],
      [
        "resend",
        api.systemAdminInvitationAction.systemAdminServiceInvitationResend,
        {
          invitationId: "inv_1",
          reason: "再送",
          redirectUrl: REDIRECT,
          sessionToken,
        },
      ],
    ] as const;
  }

  function expectNoClerkOrDbWrite(before: unknown, after: unknown) {
    expect(clerk.createInvitation).not.toHaveBeenCalled();
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    expect(clerk.getInvitationList).not.toHaveBeenCalled();
    expect(after).toEqual(before);
  }

  it("送信・取り消し・再送: strict不足ならhintを返し、ClerkとDBへ一切書かない（受入条件7）", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    await seedPendingGroupInvitation(t);
    clerk.getInvitationList.mockResolvedValue({
      data: [clerkInvitation({ publicMetadata: { groupId: "g", token: "tok-1" } })],
      totalCount: 1,
    });
    const before = await invitationWriteState(t);

    for (const [, ref, args] of serviceInvitationWriteCalls("stale-session")) {
      await expect(
        t.withIdentity(identity("admin")).action(ref as never, args as never),
      ).resolves.toEqual({
        clerk_error: {
          type: "forbidden",
          reason: "reverification-error",
          metadata: { reverification: "strict" },
        },
      });
    }

    expectNoClerkOrDbWrite(before, await invitationWriteState(t));
  });

  it("送信・取り消し・再送: 不正tokenなら再認証失敗で拒否し、ClerkとDBへ一切書かない（受入条件7）", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    await seedPendingGroupInvitation(t);
    clerk.getInvitationList.mockResolvedValue({
      data: [clerkInvitation({ publicMetadata: { groupId: "g", token: "tok-1" } })],
      totalCount: 1,
    });
    const before = await invitationWriteState(t);

    for (const [, ref, args] of serviceInvitationWriteCalls("invalid-session")) {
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

    expectNoClerkOrDbWrite(before, await invitationWriteState(t));
  });

  it("送信: Clerkへ notify:false・expiresInDays:7で作り、送信ジョブと監査ログを残す（受入条件1, 4, 6, 9）", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    const result = await t
      .withIdentity(identity("admin"))
      .action(api.systemAdminInvitationAction.systemAdminServiceInvitationSend, {
        email: "Invitee@example.test",
        reason: "家族を招待",
        redirectUrl: REDIRECT,
        sessionToken: "valid-session",
      });

    expect(result).toEqual({ clerkInvitationId: "inv_new" });
    expect(clerk.createInvitation).toHaveBeenCalledWith({
      emailAddress: "invitee@example.test",
      redirectUrl: REDIRECT,
      expiresInDays: 7,
      notify: false,
      ignoreExisting: false,
      publicMetadata: { source: "system_admin" },
    });
    const stored = await t.run(async (ctx) => ({
      jobs: await ctx.db.query("transactionalEmailJobs").take(5),
      audits: await ctx.db.query("systemAdminAuditLogs").take(5),
    }));
    expect(stored.jobs).toHaveLength(1);
    expect(stored.jobs[0]).toMatchObject({
      templateType: "service_invitation",
      status: "queued",
      recipientEmail: "invitee@example.test",
    });
    expect(stored.audits).toHaveLength(1);
    expect(stored.audits[0]).toMatchObject({
      action: "system_admin_service_invitation_created",
      targetId: "inv_new",
      targetDisplayNameSnapshot: "invitee@example.test",
    });
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
  });

  it("送信: 許可されていない戻り先originではClerkの招待を作らない", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    await expect(
      t
        .withIdentity(identity("admin"))
        .action(api.systemAdminInvitationAction.systemAdminServiceInvitationSend, {
          email: "a@example.test",
          reason: "r",
          redirectUrl: "https://evil.example.test/invitations/accept",
          sessionToken: "valid-session",
        }),
    ).rejects.toThrow("許可されていません");
    expect(clerk.createInvitation).not.toHaveBeenCalled();
  });

  it("送信: 配信停止中のアドレスは、Clerkの招待を作る前に拒否される（受入条件12）", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    await t.run((ctx) =>
      ctx.db.insert("emailSuppressions", {
        email: "bounced@example.test",
        normalizedEmail: "bounced@example.test",
        reason: "bounce",
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    await expect(
      t
        .withIdentity(identity("admin"))
        .action(api.systemAdminInvitationAction.systemAdminServiceInvitationSend, {
          email: "bounced@example.test",
          reason: "r",
          redirectUrl: REDIRECT,
          sessionToken: "valid-session",
        }),
    ).rejects.toThrow("配信できません");
    expect(clerk.createInvitation).not.toHaveBeenCalled();
  });

  it("送信: service_invitation のメールが無効なら、Clerk・送信ジョブ・監査を作らず拒否する", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    await disableServiceInvitationEmail(t);

    await expect(
      t
        .withIdentity(identity("admin"))
        .action(api.systemAdminInvitationAction.systemAdminServiceInvitationSend, {
          email: "a@example.test",
          reason: "r",
          redirectUrl: REDIRECT,
          sessionToken: "valid-session",
        }),
    ).rejects.toThrow(
      "招待メールの送信が通知設定で停止されているため、招待を送れません。通知設定で有効にしてから送ってください",
    );

    expect(clerk.createInvitation).not.toHaveBeenCalled();
    const stored = await t.run(async (ctx) => ({
      jobs: await ctx.db.query("transactionalEmailJobs").take(5),
      audits: await ctx.db.query("systemAdminAuditLogs").take(5),
    }));
    expect(stored.jobs).toHaveLength(0);
    expect(stored.audits).toHaveLength(0);
  });

  it("送信: 送信ジョブを作れなければ、作ったClerkの招待を取り消す（受入条件5）", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    // ジョブを作れない状況（payloadの検証に失敗するURL）をClerkの応答で作る
    clerk.createInvitation.mockResolvedValue({ id: "inv_new", url: "javascript:alert(1)" });
    await expect(
      t
        .withIdentity(identity("admin"))
        .action(api.systemAdminInvitationAction.systemAdminServiceInvitationSend, {
          email: "a@example.test",
          reason: "r",
          redirectUrl: REDIRECT,
          sessionToken: "valid-session",
        }),
    ).rejects.toThrow("招待を作成しませんでした");

    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_new");
    const stored = await t.run(async (ctx) => ({
      jobs: await ctx.db.query("transactionalEmailJobs").take(5),
      audits: await ctx.db.query("systemAdminAuditLogs").take(5),
    }));
    expect(stored.jobs).toHaveLength(0);
    expect(stored.audits).toHaveLength(0);
  });

  it("取り消し（グループ由来）: Clerkの招待と groupInvitations の両方を取り消し扱いにする（受入条件10）", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    const { invitationId } = await t.run(async (ctx) => {
      const groupId = await ctx.db.insert("groups", {
        name: "山田家",
        status: "active",
        createdAt: 1,
        updatedAt: 1,
      });
      const invitationId = await ctx.db.insert("groupInvitations", {
        groupId,
        email: "invitee@example.test",
        token: "tok-1",
        status: "pending",
        invitedByUserId: "owner",
        clerkInvitationId: "inv_1",
        createdAt: 1,
        updatedAt: 1,
      });
      return { groupId, invitationId };
    });
    clerk.getInvitationList.mockResolvedValue({
      data: [clerkInvitation({ publicMetadata: { groupId: "g", token: "tok-1" } })],
      totalCount: 1,
    });

    await t
      .withIdentity(identity("admin"))
      .action(api.systemAdminInvitationAction.systemAdminServiceInvitationRevoke, {
        invitationId: "inv_1",
        reason: "誤招待",
        sessionToken: "valid-session",
      });

    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_1");
    const stored = await t.run(async (ctx) => ({
      invitation: await ctx.db.get(invitationId),
      audits: await ctx.db.query("systemAdminAuditLogs").take(5),
    }));
    expect(stored.invitation?.status).toBe("revoked");
    expect(stored.audits).toHaveLength(1);
    expect(stored.audits[0]).toMatchObject({
      action: "system_admin_group_invitation_revoked",
      targetDisplayNameSnapshot: "invitee@example.test",
    });
  });

  it("取り消し（管理者由来）: Clerkを取り消し、監査ログを1件残す（受入条件6, 9）", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    await t
      .withIdentity(identity("admin"))
      .action(api.systemAdminInvitationAction.systemAdminServiceInvitationRevoke, {
        invitationId: "inv_1",
        reason: "誤送信",
        sessionToken: "valid-session",
      });
    expect(clerk.revokeInvitation).toHaveBeenCalledWith("inv_1");
    const audits = await t.run((ctx) => ctx.db.query("systemAdminAuditLogs").take(5));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: "system_admin_service_invitation_revoked",
      targetId: "inv_1",
      targetDisplayNameSnapshot: "invitee@example.test",
      reason: "誤送信",
    });
  });

  it("再送: urlがあれば取り消さずに送信ジョブだけ作り、監査ログ（再送）を残す", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    const result = await t
      .withIdentity(identity("admin"))
      .action(api.systemAdminInvitationAction.systemAdminServiceInvitationResend, {
        invitationId: "inv_1",
        reason: "届かない",
        redirectUrl: REDIRECT,
        sessionToken: "valid-session",
      });
    expect(result).toEqual({ clerkInvitationId: "inv_1", recreated: false });
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    expect(clerk.createInvitation).not.toHaveBeenCalled();
    const stored = await t.run(async (ctx) => ({
      jobs: await ctx.db.query("transactionalEmailJobs").take(5),
      audits: await ctx.db.query("systemAdminAuditLogs").take(5),
    }));
    expect(stored.jobs).toHaveLength(1);
    expect(JSON.parse(stored.jobs[0]?.payloadJson ?? "").invitationUrl).toBe(URL_1);
    expect(stored.audits).toHaveLength(1);
    expect(stored.audits[0]).toMatchObject({ action: "system_admin_service_invitation_resent" });
  });

  it("再送: service_invitation のメールが無効なら、urlが無い招待でもClerkを変更せず送信ジョブも増やさない", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    await disableServiceInvitationEmail(t);
    clerk.getInvitationList.mockResolvedValue({
      data: [clerkInvitation({ url: undefined })],
      totalCount: 1,
    });
    const before = await invitationWriteState(t);

    await expect(
      t
        .withIdentity(identity("admin"))
        .action(api.systemAdminInvitationAction.systemAdminServiceInvitationResend, {
          invitationId: "inv_1",
          reason: "再送",
          redirectUrl: REDIRECT,
          sessionToken: "valid-session",
        }),
    ).rejects.toThrow(
      "招待メールの送信が通知設定で停止されているため、招待を送れません。通知設定で有効にしてから送ってください",
    );

    expect(clerk.createInvitation).not.toHaveBeenCalled();
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();
    expect(await invitationWriteState(t)).toEqual(before);
  });

  it("一覧: Clerkの状態・招待元・送信状況・有効期限を返す（受入条件2, 13）", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    clerk.getInvitationList.mockResolvedValue({
      data: [
        clerkInvitation(),
        clerkInvitation({
          id: "inv_2",
          emailAddress: "b@example.test",
          status: "accepted",
          publicMetadata: null,
        }),
      ],
      totalCount: 2,
    });
    const admin = t.withIdentity(identity("admin"));
    // 送信ジョブがバウンスしても招待は取り消されず、一覧に送信状況が出る
    await admin.mutation(internal.systemAdminInvitation.commitSend, {
      clerkInvitationId: "inv_1",
      email: "invitee@example.test",
      invitationUrl: URL_1,
      reason: "r",
    });
    await t.run(async (ctx) => {
      const [job] = await ctx.db.query("transactionalEmailJobs").take(1);
      if (job) await ctx.db.patch(job._id, { status: "bounced", updatedAt: 5 });
    });

    const result = await admin.action(
      api.systemAdminInvitationAction.systemAdminServiceInvitationList,
      { status: "pending", query: "invitee", limit: 20, offset: 0 },
    );
    expect(clerk.getInvitationList).toHaveBeenCalledWith(
      expect.objectContaining({ status: "pending", query: "invitee", limit: 20, offset: 0 }),
    );
    expect(result.totalCount).toBe(2);
    expect(result.items[0]).toMatchObject({
      id: "inv_1",
      status: "pending",
      origin: "system_admin",
      expiresAt: 9_000,
      emailStatus: { status: "bounced" },
      canResend: true,
      canRevoke: true,
    });
    expect(result.items[1]).toMatchObject({
      id: "inv_2",
      status: "accepted",
      origin: "unknown",
      emailStatus: null,
    });
    expect(clerk.revokeInvitation).not.toHaveBeenCalled();

    const audits = await t.run((ctx) =>
      ctx.db
        .query("systemAdminAuditLogs")
        .collect()
        .then((rows) =>
          rows.filter((row) => row.action === "system_admin_service_invitation_searched"),
        ),
    );
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actorType: "system_admin",
      targetKind: "invitation",
      queryHash: "3c68f5a90d6064af85a05bca9cd70c3675d43534d4dfbd47add47b3a31232261",
      resultCount: 2,
    });
    const serialized = JSON.stringify(audits[0]);
    expect(serialized).not.toContain("invitee");
    expect(serialized).not.toContain("example.test");
  });

  it("一覧: クエリなしでも監査を1件だけ残し、招待メールを監査に書かない", async () => {
    const t = convexTest(schema, convexTestModules);
    await seedAdmin(t);
    clerk.getInvitationList.mockResolvedValue({
      data: [clerkInvitation()],
      totalCount: 1,
    });
    const admin = t.withIdentity(identity("admin"));

    await admin.action(api.systemAdminInvitationAction.systemAdminServiceInvitationList, {
      limit: 20,
      offset: 0,
    });

    const audits = await t.run((ctx) => ctx.db.query("systemAdminAuditLogs").collect());
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: "system_admin_service_invitation_searched",
      actorType: "system_admin",
      targetKind: "invitation",
      queryHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      resultCount: 1,
    });
    const serialized = JSON.stringify(audits[0]);
    expect(serialized).not.toContain("invitee");
    expect(serialized).not.toContain("example.test");
  });
});
