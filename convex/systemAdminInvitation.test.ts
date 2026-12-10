// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import schema from "./schema";
import { convexTestModules } from "./test.setup";
import {
  MAX_INVITATION_EMAIL_JOBS,
  buildResendNonce,
  invitationEmailJobKey,
} from "../lib/domain/systemAdmin/serviceInvitation";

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
      [
        "enrichList",
        "mutation",
        { clerkInvitationIds: ["inv_1"], groupIds: [], queryHash: "h", resultCount: 1 },
      ],
      ["cancelEmailJobs", "mutation", { clerkInvitationId: "inv_1" }],
      ["findRevokeOperation", "query", { clerkInvitationId: "inv_1" }],
      [
        "beginRevoke",
        "mutation",
        {
          operationId: "op-1",
          clerkInvitationId: "inv_1",
          email: "invitee@example.test",
          reason: "招待",
        },
      ],
      ["finalizeRevoke", "mutation", { operationId: "op-1" }],
      ["commitSend", "mutation", sendArgs],
      ["commitResend", "mutation", { ...sendArgs, nonce: "n1" }],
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
      expect(
        Object.fromEntries(jobs.map((job) => [job.businessDedupeKey, job.invitationJobSequence])),
      ).toEqual({
        "service_invitation:inv_1:initial": 1,
        "service_invitation:inv_1:resend:a": 2,
        "service_invitation:inv_1:resend:b": 3,
      });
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
      const admin = t.withIdentity(identity("admin"));
      await admin.mutation(internal.systemAdminInvitation.beginRevoke, {
        operationId: "op-1",
        clerkInvitationId: "inv_1",
        email: "invitee@example.test",
        reason: "誤送信",
      });
      await admin.mutation(internal.systemAdminInvitation.finalizeRevoke, { operationId: "op-1" });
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

  describe("取り消し・再送で、まだ送られていないメールを止める", () => {
    const base = {
      clerkInvitationId: "inv_1",
      email: "invitee@example.test",
      invitationUrl: INVITATION_URL,
      reason: "理由",
    };

    async function jobsOf(t: T) {
      return t.run((ctx) => ctx.db.query("transactionalEmailJobs").take(50));
    }

    it("取り消すと、再試行待ち・送信待ちのジョブを終了させ、招待URLを消す。送信済みは変えない", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const admin = t.withIdentity(identity("admin"));
      await admin.mutation(internal.systemAdminInvitation.commitSend, base);
      await admin.mutation(internal.systemAdminInvitation.commitResend, { ...base, nonce: "a" });
      await admin.mutation(internal.systemAdminInvitation.commitSend, {
        ...base,
        clerkInvitationId: "inv_2",
      });
      await t.run(async (ctx) => {
        for (const job of await ctx.db.query("transactionalEmailJobs").take(10)) {
          if (job.businessDedupeKey === "service_invitation:inv_1:initial") {
            await ctx.db.patch(job._id, { status: "retrying" });
          }
          if (job.businessDedupeKey === "service_invitation:inv_1:resend:a") {
            await ctx.db.patch(job._id, { status: "sent", payloadJson: "{}" });
          }
        }
      });

      await admin.mutation(internal.systemAdminInvitation.beginRevoke, {
        operationId: "op-1",
        clerkInvitationId: "inv_1",
        email: base.email,
        reason: "誤送信",
      });
      await admin.mutation(internal.systemAdminInvitation.finalizeRevoke, { operationId: "op-1" });

      const byKey = Object.fromEntries(
        (await jobsOf(t)).map((job) => [job.businessDedupeKey, job]),
      );
      expect(byKey["service_invitation:inv_1:initial"]).toMatchObject({
        status: "suppressed",
        errorCode: "invitation_revoked",
      });
      expect(byKey["service_invitation:inv_1:initial"]?.payloadJson).not.toContain("secret-ticket");
      expect(byKey["service_invitation:inv_1:resend:a"]?.status).toBe("sent");
      // 別の招待のジョブは触らない
      expect(byKey["service_invitation:inv_2:initial"]?.status).toBe("queued");
      expect(byKey["service_invitation:inv_2:initial"]?.payloadJson).toContain("secret-ticket");
    });

    it("初回送信の確定より前に別の管理者が取り消しを始めていたら、送信ジョブも監査も作らない", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const admin = t.withIdentity(identity("admin"));
      await admin.mutation(internal.systemAdminInvitation.beginRevoke, {
        operationId: "op-race",
        clerkInvitationId: "inv_1",
        email: base.email,
        reason: "誤送信",
      });

      await expect(admin.mutation(internal.systemAdminInvitation.commitSend, base)).rejects.toThrow(
        "招待は取り消されています",
      );

      const { jobs, audits } = await readAll(t);
      expect(jobs).toHaveLength(0);
      expect(audits).toHaveLength(0);
    });

    it("作り直しの再送は、旧招待の取り消し操作がなければ確定しない", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const admin = t.withIdentity(identity("admin"));

      await expect(
        admin.mutation(internal.systemAdminInvitation.commitResend, {
          ...base,
          clerkInvitationId: "inv_new",
          nonce: "n1",
          previousClerkInvitationId: "inv_1",
          recreated: true,
        }),
      ).rejects.toThrow("取り消し操作が見つかりません");

      const { jobs, audits } = await readAll(t);
      expect(jobs).toHaveLength(0);
      expect(audits).toHaveLength(0);
    });

    it("cancelEmailJobs は未送信のジョブだけを終了させ、監査は残さない", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const admin = t.withIdentity(identity("admin"));
      await admin.mutation(internal.systemAdminInvitation.commitResend, { ...base, nonce: "a" });
      await admin.mutation(internal.systemAdminInvitation.cancelEmailJobs, {
        clerkInvitationId: "inv_1",
      });
      const [job] = await jobsOf(t);
      expect(job).toMatchObject({ status: "suppressed", errorCode: "invitation_revoked" });
      expect(job?.payloadJson).not.toContain("secret-ticket");
      expect((await readAll(t)).audits).toHaveLength(1);
    });

    it("作り直した再送は、旧招待の取り消しを同じ確定で監査に残し、旧招待のジョブを止める", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const admin = t.withIdentity(identity("admin"));
      await admin.mutation(internal.systemAdminInvitation.commitSend, base);
      await admin.mutation(internal.systemAdminInvitation.beginRevoke, {
        operationId: "op-recreate",
        clerkInvitationId: "inv_1",
        email: base.email,
        reason: base.reason,
      });
      await admin.mutation(internal.systemAdminInvitation.commitResend, {
        ...base,
        clerkInvitationId: "inv_new",
        nonce: "n1",
        previousClerkInvitationId: "inv_1",
        revokeOperationId: "op-recreate",
        recreated: true,
      });

      const { audits } = await readAll(t);
      const operation = await t.run((ctx) =>
        ctx.db
          .query("systemAdminInvitationOperations")
          .withIndex("by_operation_id", (q) => q.eq("operationId", "op-recreate"))
          .unique(),
      );
      expect(operation?.status).toBe("completed");
      expect(audits.map((a) => [a.action, a.targetId])).toEqual([
        ["system_admin_service_invitation_created", "inv_1"],
        ["system_admin_service_invitation_revoked", "inv_1"],
        ["system_admin_service_invitation_resent", "inv_new"],
      ]);
      const jobs = await jobsOf(t);
      expect(
        jobs.find((j) => j.businessDedupeKey === "service_invitation:inv_1:initial")?.status,
      ).toBe("suppressed");
      const fresh = jobs.find(
        (j) => j.businessDedupeKey === "service_invitation:inv_new:resend:n1",
      );
      expect(fresh?.status).toBe("queued");
      expect(JSON.parse(fresh?.payloadJson ?? "")).toMatchObject({ expiresInDays: 7 });
    });

    it("既存のurlの再送は、実際の期限（expiresAt）を送信ジョブに持たせ、日数は持たせない。期限不明なら何も持たせない", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const admin = t.withIdentity(identity("admin"));
      await admin.mutation(internal.systemAdminInvitation.commitResend, {
        ...base,
        nonce: "a",
        expiresAt: 1_800_000_000_000,
      });
      await admin.mutation(internal.systemAdminInvitation.commitResend, { ...base, nonce: "b" });
      const jobs = await jobsOf(t);
      const payload = (suffix: string) =>
        JSON.parse(jobs.find((j) => j.businessDedupeKey?.endsWith(suffix))?.payloadJson ?? "{}");
      expect(payload(":resend:a")).toEqual({
        invitationUrl: INVITATION_URL,
        expiresAt: 1_800_000_000_000,
      });
      expect(payload(":resend:b")).toEqual({ invitationUrl: INVITATION_URL });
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
      vi.setSystemTime(1_000);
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

      const result = await admin.mutation(internal.systemAdminInvitation.enrichList, {
        clerkInvitationIds: ["inv_1", "inv_10", "inv_none"],
        groupIds: [],
        queryHash: "h",
        resultCount: 3,
      });
      expect(result.emailStatuses).toEqual([
        { clerkInvitationId: "inv_1", status: "bounced", errorCode: "bounce", updatedAt: 20_000 },
        expect.objectContaining({ clerkInvitationId: "inv_10", status: "queued" }),
      ]);
    });

    async function insertJob(
      t: T,
      key: string,
      status: "queued" | "sent" | "bounced",
      invitationJobSequence?: number,
    ) {
      await t.run((ctx) =>
        ctx.db.insert("transactionalEmailJobs", {
          templateType: key.startsWith("group_invitation:")
            ? "group_invitation"
            : "service_invitation",
          payloadJson: "{}",
          recipientEmail: "invitee@example.test",
          normalizedRecipientEmail: "invitee@example.test",
          subject: "s",
          provider: "resend",
          attemptCount: 0,
          maxAttempts: 6,
          updatedAt: 1,
          createdAt: 1,
          status,
          businessDedupeKey: key,
          ...(invitationJobSequence === undefined ? {} : { invitationJobSequence }),
        }),
      );
    }

    async function latestStatus(t: T) {
      const result = await t
        .withIdentity(identity("admin"))
        .mutation(internal.systemAdminInvitation.enrichList, {
          clerkInvitationIds: ["inv_1"],
          groupIds: [],
          queryHash: "h",
          resultCount: 1,
        });
      return result.emailStatuses[0]?.status;
    }

    it("グループ招待の送信ジョブもClerkの招待IDで送信状況を返す", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      await insertJob(t, invitationEmailJobKey("inv_1", "initial", "group_invitation"), "queued");
      expect(await latestStatus(t)).toBe("queued");
    });

    it("最新は保存した順で決める。nonceが同時刻で辞書順が逆でも、後に保存した再送が最新", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      await insertJob(t, invitationEmailJobKey("inv_1", "initial"), "queued");
      // 同じミリ秒のnonce。先に保存したほうが辞書順で後ろ
      await insertJob(
        t,
        invitationEmailJobKey("inv_1", `resend:${buildResendNonce(1000, "zzz")}`),
        "sent",
      );
      await insertJob(
        t,
        invitationEmailJobKey("inv_1", `resend:${buildResendNonce(1000, "aaa")}`),
        "bounced",
      );
      expect(await latestStatus(t)).toBe("bounced");
    });

    it("sequenceがあるジョブは保存順ではなくsequenceの大きいほうを最新にする", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      // 後から保存されても、sequenceが小さいジョブは最新にしない。
      await insertJob(t, invitationEmailJobKey("inv_1", "resend:newer"), "sent", 2);
      await insertJob(t, invitationEmailJobKey("inv_1", "resend:older"), "bounced", 1);
      expect(await latestStatus(t)).toBe("sent");
    });

    it("nonceを作った順と保存した順が逆でも、後に保存した再送が最新", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      await insertJob(t, invitationEmailJobKey("inv_1", "initial"), "queued");
      // 新しい時刻のnonceのジョブを先に保存し、古い時刻のnonceのジョブを後に保存する
      await insertJob(
        t,
        invitationEmailJobKey("inv_1", `resend:${buildResendNonce(9000, "a")}`),
        "sent",
      );
      await insertJob(
        t,
        invitationEmailJobKey("inv_1", `resend:${buildResendNonce(1000, "b")}`),
        "bounced",
      );
      expect(await latestStatus(t)).toBe("bounced");
    });

    it("再送の回数に上限があり、上限に達した招待には新しい送信ジョブを作らない（最新の取りこぼしを防ぐ）", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const admin = t.withIdentity(identity("admin"));
      const base = {
        clerkInvitationId: "inv_1",
        email: "invitee@example.test",
        invitationUrl: INVITATION_URL,
        reason: "r",
      };
      await admin.mutation(internal.systemAdminInvitation.commitSend, base);
      for (let i = 1; i < MAX_INVITATION_EMAIL_JOBS; i += 1) {
        await admin.mutation(internal.systemAdminInvitation.commitResend, {
          ...base,
          nonce: `n${i}`,
        });
      }
      await expect(
        admin.mutation(internal.systemAdminInvitation.commitResend, { ...base, nonce: "over" }),
      ).rejects.toThrow("再送回数が上限");
      const counts = await t.run(async (ctx) => ({
        jobs: (await ctx.db.query("transactionalEmailJobs").take(100)).length,
        audits: (await ctx.db.query("systemAdminAuditLogs").take(100)).length,
      }));
      expect(counts).toEqual({
        jobs: MAX_INVITATION_EMAIL_JOBS,
        audits: MAX_INVITATION_EMAIL_JOBS,
      });
    });

    it("グループ名を返し、IDとして不正な値や存在しないグループは無視する", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const groupId = await t.run((ctx) =>
        ctx.db.insert("groups", { name: "山田家", status: "active", createdAt: 1, updatedAt: 1 }),
      );
      const result = await t
        .withIdentity(identity("admin"))
        .mutation(internal.systemAdminInvitation.enrichList, {
          clerkInvitationIds: [],
          groupIds: [groupId, "not-a-valid-id", "users:abc"],
          queryHash: "h",
          resultCount: 0,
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

describe("system admin service invitation revocation operations", () => {
  const base = {
    clerkInvitationId: "inv_1",
    email: "invitee@example.test",
    invitationUrl: INVITATION_URL,
    reason: "理由",
  };

  it("取り消し操作の開始が再送確定を止め、確定は冪等に監査とジョブ停止を行う", async () => {
    const t = convexTest(schema, convexTestModules);
    await seed(t);
    const admin = t.withIdentity(identity("admin"));
    await admin.mutation(internal.systemAdminInvitation.commitSend, base);

    const started = await admin.mutation(internal.systemAdminInvitation.beginRevoke, {
      operationId: "op-1",
      clerkInvitationId: "inv_1",
      email: base.email,
      reason: "誤送信",
    });
    expect(started).toEqual({ operationId: "op-1", status: "started" });

    await expect(
      admin.mutation(internal.systemAdminInvitation.commitResend, { ...base, nonce: "r1" }),
    ).rejects.toThrow("招待は取り消されています");

    await admin.mutation(internal.systemAdminInvitation.finalizeRevoke, { operationId: "op-1" });
    await admin.mutation(internal.systemAdminInvitation.finalizeRevoke, { operationId: "op-1" });

    const state = await t.run(async (ctx) => ({
      jobs: await ctx.db.query("transactionalEmailJobs").take(20),
      audits: await ctx.db.query("systemAdminAuditLogs").take(20),
      operation: await ctx.db
        .query("systemAdminInvitationOperations")
        .withIndex("by_operation_id", (q) => q.eq("operationId", "op-1"))
        .unique(),
    }));
    expect(state.operation?.status).toBe("completed");
    expect(state.jobs).toHaveLength(1);
    expect(state.jobs[0]).toMatchObject({ status: "suppressed", errorCode: "invitation_revoked" });
    expect(
      state.audits.filter((audit) => audit.action === "system_admin_service_invitation_revoked"),
    ).toHaveLength(1);
    await expect(
      admin.query(internal.systemAdminInvitation.findRevokeOperation, {
        clerkInvitationId: "inv_1",
      }),
    ).resolves.toEqual({ operationId: "op-1", status: "completed" });
  });

  it("送信中のジョブは状態をprocessingのままにし、取り消し印とURL消去だけ残す", async () => {
    const t = convexTest(schema, convexTestModules);
    await seed(t);
    const admin = t.withIdentity(identity("admin"));
    await admin.mutation(internal.systemAdminInvitation.commitSend, base);
    await t.run(async (ctx) => {
      const [job] = await ctx.db.query("transactionalEmailJobs").take(1);
      if (job) await ctx.db.patch(job._id, { status: "processing" });
    });

    await admin.mutation(internal.systemAdminInvitation.beginRevoke, {
      operationId: "op-1",
      clerkInvitationId: "inv_1",
      email: base.email,
      reason: "誤送信",
    });
    await admin.mutation(internal.systemAdminInvitation.finalizeRevoke, { operationId: "op-1" });

    const [job] = await t.run((ctx) => ctx.db.query("transactionalEmailJobs").take(1));
    expect(job?.status).toBe("processing");
    expect(job?.cancelRequestedAt).toEqual(expect.any(Number));
    expect(job?.payloadJson).not.toContain("secret-ticket");
  });

  // 確定（finalizeRevoke）はClerkの取り消しの後に走るため、ここでは呼ばない。
  // Clerkの取り消し後に確定が失敗した場合も、Clerkの取り消し自体が失敗した場合も、Convexでは
  // 取り消し操作が started のまま残る同じ状態になる。
  describe("取り消しの開始で、確定を待たずに未送信のメールを止める", () => {
    async function operationsOf(t: T) {
      return t.run((ctx) => ctx.db.query("systemAdminInvitationOperations").take(10));
    }

    it("開始だけで送信待ち・再試行待ちのジョブを終了させ、URLを消す。送信済み・別の招待・監査は変えない", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const admin = t.withIdentity(identity("admin"));
      await admin.mutation(internal.systemAdminInvitation.commitSend, base);
      await admin.mutation(internal.systemAdminInvitation.commitResend, { ...base, nonce: "a" });
      await admin.mutation(internal.systemAdminInvitation.commitResend, { ...base, nonce: "b" });
      await admin.mutation(internal.systemAdminInvitation.commitSend, {
        ...base,
        clerkInvitationId: "inv_2",
      });
      await t.run(async (ctx) => {
        for (const job of await ctx.db.query("transactionalEmailJobs").take(10)) {
          if (job.businessDedupeKey === "service_invitation:inv_1:resend:a") {
            await ctx.db.patch(job._id, { status: "retrying" });
          }
          if (job.businessDedupeKey === "service_invitation:inv_1:resend:b") {
            await ctx.db.patch(job._id, { status: "sent", payloadJson: "{}" });
          }
        }
      });
      const auditsBefore = (await readAll(t)).audits.map((audit) => audit.action);

      await admin.mutation(internal.systemAdminInvitation.beginRevoke, {
        operationId: "op-1",
        clerkInvitationId: "inv_1",
        email: base.email,
        reason: "誤送信",
      });

      const { jobs, audits } = await readAll(t);
      const byKey = Object.fromEntries(jobs.map((job) => [job.businessDedupeKey, job]));
      for (const key of ["service_invitation:inv_1:initial", "service_invitation:inv_1:resend:a"]) {
        expect(byKey[key]).toMatchObject({ status: "suppressed", errorCode: "invitation_revoked" });
        expect(byKey[key]?.nextRetryAt).toBeUndefined();
        expect(byKey[key]?.payloadJson).not.toContain("secret-ticket");
      }
      expect(byKey["service_invitation:inv_1:resend:b"]?.status).toBe("sent");
      expect(byKey["service_invitation:inv_2:initial"]?.status).toBe("queued");
      expect(byKey["service_invitation:inv_2:initial"]?.payloadJson).toContain("secret-ticket");
      // 監査は確定で1件だけ残すので、開始では増やさない。
      expect(audits.map((audit) => audit.action)).toEqual(auditsBefore);
      expect((await operationsOf(t)).map((operation) => operation.status)).toEqual(["started"]);
    });

    it("開始の時点で送信中のジョブは processing のまま、取り消し印とURL消去だけ残す", async () => {
      const t = convexTest(schema, convexTestModules);
      await seed(t);
      const admin = t.withIdentity(identity("admin"));
      await admin.mutation(internal.systemAdminInvitation.commitSend, base);
      await t.run(async (ctx) => {
        const [job] = await ctx.db.query("transactionalEmailJobs").take(1);
        if (job) await ctx.db.patch(job._id, { status: "processing" });
      });

      await admin.mutation(internal.systemAdminInvitation.beginRevoke, {
        operationId: "op-1",
        clerkInvitationId: "inv_1",
        email: base.email,
        reason: "誤送信",
      });

      const [job] = await t.run((ctx) => ctx.db.query("transactionalEmailJobs").take(1));
      expect(job?.status).toBe("processing");
      expect(job?.cancelRequestedAt).toEqual(expect.any(Number));
      expect(job?.payloadJson).not.toContain("secret-ticket");
    });

    it("開始済みの操作が残る招待で取り消しを再試行すると、操作を増やさずに未送信のジョブを止める", async () => {
      const t = convexTest(schema, convexTestModules);
      const { admin: adminDocId } = await seed(t);
      const admin = t.withIdentity(identity("admin"));
      await admin.mutation(internal.systemAdminInvitation.commitSend, base);
      // 開始でジョブを止める前に始まった操作が、確定されずに残っている状態。
      await t.run((ctx) =>
        ctx.db.insert("systemAdminInvitationOperations", {
          operationId: "op-old",
          type: "revoke",
          clerkInvitationId: "inv_1",
          email: base.email,
          actorUserId: adminDocId,
          reason: "誤送信",
          status: "started",
          createdAt: 1,
          updatedAt: 1,
        }),
      );

      const started = await admin.mutation(internal.systemAdminInvitation.beginRevoke, {
        operationId: "op-retry",
        clerkInvitationId: "inv_1",
        email: base.email,
        reason: "再試行",
      });

      expect(started).toEqual({ operationId: "op-old", status: "started" });
      expect((await operationsOf(t)).map((operation) => operation.operationId)).toEqual(["op-old"]);
      const [job] = await t.run((ctx) => ctx.db.query("transactionalEmailJobs").take(1));
      expect(job).toMatchObject({ status: "suppressed", errorCode: "invitation_revoked" });
      expect(job?.payloadJson).not.toContain("secret-ticket");
    });
  });
});
