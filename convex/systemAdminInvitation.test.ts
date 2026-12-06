// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import schema from "./schema";
import { convexTestModules } from "./test.setup";

type T = ReturnType<typeof convexTest>;

const identity = (userId: string) => ({
  tokenIdentifier: userId,
  subject: `clerk-${userId}`,
  issuer: "https://issuer.example",
});

const INVITATION_URL = "https://clerk.example/v1/tickets/accept?ticket=secret-ticket";

async function seed(t: T) {
  return t.run(async (ctx) => {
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
      email: "registered@example.test",
      createdAt: 1,
      updatedAt: 1,
    });
    const revokedAdminUser = await ctx.db.insert("users", {
      userId: "former-admin",
      displayName: "元管理者",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("systemAdmins", {
      userId: revokedAdminUser,
      status: "revoked",
      createdAt: 1,
      updatedAt: 1,
      grantedAt: 1,
      grantReason: "test",
    });
    return { admin };
  });
}

async function readAll(t: T) {
  return t.run(async (ctx) => ({
    jobs: await ctx.db.query("transactionalEmailJobs").take(20),
    audits: await ctx.db.query("systemAdminAuditLogs").take(20),
  }));
}

describe("system admin service invitation (convex)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("認可（受入条件8）", () => {
    const sendArgs = {
      clerkInvitationId: "inv_1",
      email: "invitee@example.test",
      invitationUrl: INVITATION_URL,
      reason: "招待",
    };
    const calls = [
      ["authorizeAdmin", "query", {}],
      ["prepareSend", "query", { email: "invitee@example.test", reason: "招待" }],
      ["prepareOperation", "query", { reason: "招待" }],
      ["assertDeliverable", "query", { email: "invitee@example.test" }],
      [
        "findPendingGroupInvitation",
        "query",
        { groupInvitationToken: "tok", clerkInvitationId: "inv_1" },
      ],
      ["enrichList", "query", { clerkInvitationIds: ["inv_1"], groupIds: [] }],
      [
        "recordRevokeFailure",
        "mutation",
        { clerkInvitationId: "inv_1", email: "invitee@example.test", reason: "招待" },
      ],
      ["commitSend", "mutation", sendArgs],
      ["commitResend", "mutation", { ...sendArgs, nonce: "n1" }],
      [
        "commitRevoke",
        "mutation",
        { clerkInvitationId: "inv_1", email: "invitee@example.test", reason: "招待" },
      ],
    ] as const;

    it.each(calls)(
      "%s は未認証・一般ユーザー・剥奪済み管理者を拒否し、ジョブも監査ログも作らない",
      async (name, kind, args) => {
        const t = convexTest(schema, convexTestModules);
        await seed(t);
        const fn = internal.systemAdminInvitation[name];
        for (const caller of [undefined, "member", "former-admin", "unknown-user"]) {
          const scoped = caller === undefined ? t : t.withIdentity(identity(caller));
          const run =
            kind === "query"
              ? () => scoped.query(fn as never, args as never)
              : () => scoped.mutation(fn as never, args as never);
          await expect(run()).rejects.toThrow("システム管理者権限が必要です");
        }
        const { jobs, audits } = await readAll(t);
        expect(jobs).toHaveLength(0);
        expect(audits).toHaveLength(0);
      },
    );
  });

  describe("送信の前提（受入条件11, 12）", () => {
    it("メールを正規化して返す", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      await expect(
        t.withIdentity(identity("admin")).query(internal.systemAdminInvitation.prepareSend, {
          email: "  Invitee@Example.TEST ",
          reason: " 家族を招待 ",
        }),
      ).resolves.toEqual({ email: "invitee@example.test", reason: "家族を招待" });
    });

    it.each([
      ["形式不正", { email: "foo", reason: "r" }, "メールアドレスの形式が正しくありません"],
      ["理由が空", { email: "a@example.test", reason: "  " }, "理由は1〜500文字"],
      ["登録済み", { email: "Registered@example.test", reason: "r" }, "すでに登録されています"],
    ])("%s は日本語のエラーで拒否する", async (_name, args, message) => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      await expect(
        t.withIdentity(identity("admin")).query(internal.systemAdminInvitation.prepareSend, args),
      ).rejects.toThrow(message);
    });

    it("suppression済みのアドレスを、Clerkの招待を作る前の段階で拒否する", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      await t.run((ctx) =>
        ctx.db.insert("emailSuppressions", {
          email: "bounced@example.test",
          normalizedEmail: "bounced@example.test",
          reason: "bounce",
          createdAt: 1,
          updatedAt: 1,
        }),
      );
      const admin = t.withIdentity(identity("admin"));
      await expect(
        admin.query(internal.systemAdminInvitation.prepareSend, {
          email: "Bounced@example.test",
          reason: "r",
        }),
      ).rejects.toThrow("配信できません");
      await expect(
        admin.query(internal.systemAdminInvitation.assertDeliverable, {
          email: "bounced@example.test",
        }),
      ).rejects.toThrow("配信できません");
    });
  });

  describe("送信の確定（受入条件1, 5, 6, 7, 9）", () => {
    it("queuedの service_invitation ジョブと監査ログを1件ずつ作る", async () => {
      const t = convexTest(schema, convexTestModules);
      const { admin } = await seed(t);
      await t.withIdentity(identity("admin")).mutation(internal.systemAdminInvitation.commitSend, {
        clerkInvitationId: "inv_1",
        email: "Invitee@Example.test",
        invitationUrl: INVITATION_URL,
        reason: "家族を招待",
      });

      const { jobs, audits } = await readAll(t);
      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({
        templateType: "service_invitation",
        status: "queued",
        recipientEmail: "invitee@example.test",
        normalizedRecipientEmail: "invitee@example.test",
        subject: "Suzumemoへのご招待",
        businessDedupeKey: "service_invitation:inv_1:initial",
      });
      expect(JSON.parse(jobs[0]?.payloadJson ?? "")).toEqual({
        invitationUrl: INVITATION_URL,
        expiresInDays: 7,
      });
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        action: "system_admin_service_invitation_created",
        actorType: "system_admin",
        actorUserId: admin,
        targetKind: "invitation",
        targetId: "inv_1",
        targetDisplayNameSnapshot: "invitee@example.test",
        reason: "家族を招待",
        result: "success",
      });
      expect(JSON.stringify(audits)).not.toContain("secret-ticket");
    });

    it("送信ジョブを作れなければ（不正なURL）、ジョブも監査ログも残さず失敗する", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      await expect(
        t.withIdentity(identity("admin")).mutation(internal.systemAdminInvitation.commitSend, {
          clerkInvitationId: "inv_1",
          email: "invitee@example.test",
          invitationUrl: "javascript:alert(1)",
          reason: "招待",
        }),
      ).rejects.toThrow();
      const { jobs, audits } = await readAll(t);
      expect(jobs).toHaveLength(0);
      expect(audits).toHaveLength(0);
    });

    it("再送は同じ招待でも回ごとに別の送信ジョブを作り、監査ログ（再送）を1件残す", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const admin = t.withIdentity(identity("admin"));
      const base = {
        clerkInvitationId: "inv_1",
        email: "invitee@example.test",
        invitationUrl: INVITATION_URL,
        reason: "届かない",
      };
      await admin.mutation(internal.systemAdminInvitation.commitSend, { ...base, reason: "招待" });
      await admin.mutation(internal.systemAdminInvitation.commitResend, { ...base, nonce: "a" });
      await admin.mutation(internal.systemAdminInvitation.commitResend, { ...base, nonce: "b" });

      const { jobs, audits } = await readAll(t);
      expect(jobs.map((job) => job.businessDedupeKey).sort()).toEqual([
        "service_invitation:inv_1:initial",
        "service_invitation:inv_1:resend:a",
        "service_invitation:inv_1:resend:b",
      ]);
      expect(audits.map((audit) => audit.action)).toEqual([
        "system_admin_service_invitation_created",
        "system_admin_service_invitation_resent",
        "system_admin_service_invitation_resent",
      ]);
      expect(audits[1]).toMatchObject({
        targetId: "inv_1",
        targetDisplayNameSnapshot: "invitee@example.test",
        reason: "届かない",
      });
    });

    it("取り消しは監査ログ（取り消し）を1件だけ残す", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      await t
        .withIdentity(identity("admin"))
        .mutation(internal.systemAdminInvitation.commitRevoke, {
          clerkInvitationId: "inv_1",
          email: "invitee@example.test",
          reason: "誤送信",
        });
      const { jobs, audits } = await readAll(t);
      expect(jobs).toHaveLength(0);
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        action: "system_admin_service_invitation_revoked",
        targetKind: "invitation",
        targetId: "inv_1",
        targetDisplayNameSnapshot: "invitee@example.test",
        reason: "誤送信",
        result: "success",
      });
    });
  });

  describe("取り消し後に確定できなかったときの監査（P2-2）", () => {
    it("拒否（denied）の監査を1件残し、メールアドレスとClerk招待IDを記録する", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      await t
        .withIdentity(identity("admin"))
        .mutation(internal.systemAdminInvitation.recordRevokeFailure, {
          clerkInvitationId: "inv_1",
          email: "Invitee@example.test",
          reason: "誤送信",
        });
      const { audits } = await readAll(t);
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        action: "system_admin_service_invitation_revoked",
        targetId: "inv_1",
        targetDisplayNameSnapshot: "invitee@example.test",
        result: "denied",
      });
    });
  });

  describe("一覧の付加情報（受入条件13）", () => {
    it("招待IDに紐づく最新の送信ジョブの状況を返す。バウンスしても招待は取り消されない", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const admin = t.withIdentity(identity("admin"));
      const base = {
        clerkInvitationId: "inv_1",
        email: "invitee@example.test",
        invitationUrl: INVITATION_URL,
        reason: "招待",
      };
      await admin.mutation(internal.systemAdminInvitation.commitSend, base);
      vi.setSystemTime(10_000);
      await admin.mutation(internal.systemAdminInvitation.commitResend, { ...base, nonce: "a" });
      // inv_10 は inv_1 の前方一致に混ざらない
      await admin.mutation(internal.systemAdminInvitation.commitSend, {
        ...base,
        clerkInvitationId: "inv_10",
      });
      await t.run(async (ctx) => {
        const jobs = await ctx.db.query("transactionalEmailJobs").take(10);
        for (const job of jobs) {
          if (job.businessDedupeKey === "service_invitation:inv_1:resend:a") {
            await ctx.db.patch(job._id, {
              status: "bounced",
              errorCode: "bounce",
              updatedAt: 20_000,
            });
          }
        }
      });

      const result = await admin.query(internal.systemAdminInvitation.enrichList, {
        clerkInvitationIds: ["inv_1", "inv_10", "inv_none"],
        groupIds: [],
      });
      expect(result.emailStatuses).toEqual([
        { clerkInvitationId: "inv_1", status: "bounced", errorCode: "bounce", updatedAt: 20_000 },
        expect.objectContaining({ clerkInvitationId: "inv_10", status: "queued" }),
      ]);
    });

    it("グループ名を返し、IDとして不正な値や存在しないグループは無視する", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const groupId = await t.run((ctx) =>
        ctx.db.insert("groups", { name: "山田家", status: "active", createdAt: 1, updatedAt: 1 }),
      );
      const result = await t
        .withIdentity(identity("admin"))
        .query(internal.systemAdminInvitation.enrichList, {
          clerkInvitationIds: [],
          groupIds: [groupId, "not-a-valid-id", "users:abc"],
        });
      expect(result.groupNames).toEqual([{ groupId, name: "山田家" }]);
    });
  });

  describe("グループ由来の招待の特定", () => {
    it("tokenとClerk招待IDが一致する pending の groupInvitations だけを返す", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const { groupId, invitationId } = await t.run(async (ctx) => {
        const groupId = await ctx.db.insert("groups", {
          name: "G",
          status: "active",
          createdAt: 1,
          updatedAt: 1,
        });
        const invitationId = await ctx.db.insert("groupInvitations", {
          groupId,
          email: "i@example.test",
          token: "tok-1",
          status: "pending",
          invitedByUserId: "owner",
          clerkInvitationId: "inv_g",
          createdAt: 1,
          updatedAt: 1,
        });
        return { groupId, invitationId };
      });
      const admin = t.withIdentity(identity("admin"));
      const find = (args: { groupInvitationToken: string; clerkInvitationId: string }) =>
        admin.query(internal.systemAdminInvitation.findPendingGroupInvitation, args);

      await expect(
        find({ groupInvitationToken: "tok-1", clerkInvitationId: "inv_g" }),
      ).resolves.toEqual({
        groupId,
        invitationId,
      });
      await expect(
        find({ groupInvitationToken: "tok-1", clerkInvitationId: "inv_other" }),
      ).resolves.toBeNull();
      await expect(
        find({ groupInvitationToken: "nope", clerkInvitationId: "inv_g" }),
      ).resolves.toBeNull();
      await t.run((ctx) => ctx.db.patch(invitationId, { status: "revoked" }));
      await expect(
        find({ groupInvitationToken: "tok-1", clerkInvitationId: "inv_g" }),
      ).resolves.toBeNull();
    });
  });
});
