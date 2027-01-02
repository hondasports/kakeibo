// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { convexTestModules } from "../test.setup";

const owner = "https://issuer.example|owner";
const invitationUrl = "https://clerk.example/accept?ticket=secret-ticket";

const identity = (userId: string) => ({
  tokenIdentifier: userId,
  subject: userId,
  issuer: "https://issuer.example",
});

async function seedOwnerGroup(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => {
    const groupId = await ctx.db.insert("groups", {
      name: "佐藤家",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("users", {
      userId: owner,
      displayName: "佐藤太郎",
      email: "owner@example.test",
      activeGroupId: groupId,
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("groupMembers", {
      groupId,
      userId: owner,
      role: "owner",
      createdAt: 1,
      updatedAt: 1,
    });
    return { groupId };
  });
}

async function insertQueuedGroupInvitationEmailJob(
  t: ReturnType<typeof convexTest>,
  clerkInvitationId: string,
  status: "queued" | "retrying" = "queued",
) {
  return await t.run(async (ctx) =>
    ctx.db.insert("transactionalEmailJobs", {
      templateType: "group_invitation",
      payloadJson: JSON.stringify({
        invitationUrl,
        groupName: "佐藤家",
        inviterName: "佐藤太郎",
        expiresInDays: 7,
      }),
      recipientEmail: "invitee@example.test",
      normalizedRecipientEmail: "invitee@example.test",
      subject: "Suzumemoのグループへのご招待",
      businessDedupeKey: `group_invitation:${clerkInvitationId}:initial`,
      provider: "resend",
      status,
      attemptCount: 0,
      maxAttempts: 6,
      createdAt: 1,
      updatedAt: 1,
    }),
  );
}

describe("グループ招待メール送信ジョブ", () => {
  it("招待確定で group_invitation ジョブを1件作り、再実行でも重複させない", async () => {
    const t = convexTest(schema, convexTestModules);
    const { groupId } = await seedOwnerGroup(t);
    await t.run((ctx) =>
      ctx.db.insert("groupInvitations", {
        groupId,
        email: "invitee@example.test",
        token: "invite-token",
        status: "pending",
        invitedByUserId: owner,
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    const args = {
      groupId,
      email: "invitee@example.test",
      token: "invite-token",
      invitedByUserId: owner,
      clerkInvitationId: "clerk-invite-1",
      invitationUrl,
    };

    await t
      .withIdentity(identity(owner))
      .mutation(internal.groups.invitations.completeGroupInvitationWithEmail, args);
    await t
      .withIdentity(identity(owner))
      .mutation(internal.groups.invitations.completeGroupInvitationWithEmail, args);

    const result = await t.run(async (ctx) => ({
      invitations: await ctx.db.query("groupInvitations").collect(),
      jobs: await ctx.db.query("transactionalEmailJobs").collect(),
    }));
    expect(result.invitations).toHaveLength(1);
    expect(result.invitations[0]).toMatchObject({
      status: "pending",
      clerkInvitationId: "clerk-invite-1",
    });
    expect(result.jobs).toHaveLength(1);
    expect(result.jobs[0]).toMatchObject({
      templateType: "group_invitation",
      recipientEmail: "invitee@example.test",
      businessDedupeKey: "group_invitation:clerk-invite-1:initial",
      status: "queued",
    });
    expect(JSON.parse(result.jobs[0]?.payloadJson ?? "")).toEqual({
      invitationUrl,
      groupName: "佐藤家",
      inviterName: "佐藤太郎",
      expiresInDays: 7,
    });
  });

  it("送信ジョブのpayloadが不正なら確定patchも残さない", async () => {
    const t = convexTest(schema, convexTestModules);
    const { groupId } = await seedOwnerGroup(t);
    const invitationId = await t.run((ctx) =>
      ctx.db.insert("groupInvitations", {
        groupId,
        email: "invitee@example.test",
        token: "invite-token",
        status: "pending",
        invitedByUserId: owner,
        createdAt: 1,
        updatedAt: 1,
      }),
    );

    await expect(
      t
        .withIdentity(identity(owner))
        .mutation(internal.groups.invitations.completeGroupInvitationWithEmail, {
          groupId,
          email: "invitee@example.test",
          token: "invite-token",
          invitedByUserId: owner,
          clerkInvitationId: "clerk-invite-1",
          invitationUrl: "javascript:alert(1)",
        }),
    ).rejects.toThrow();

    const result = await t.run(async (ctx) => ({
      invitation: await ctx.db.get(invitationId),
      jobs: await ctx.db.query("transactionalEmailJobs").collect(),
    }));
    expect(result.invitation).toMatchObject({ status: "pending" });
    expect(result.invitation?.clerkInvitationId).toBeUndefined();
    expect(result.jobs).toEqual([]);
  });

  it("予約した招待が確定までに消えていれば、作り直さずに拒否する", async () => {
    const t = convexTest(schema, convexTestModules);
    const { groupId } = await seedOwnerGroup(t);

    await expect(
      t
        .withIdentity(identity(owner))
        .mutation(internal.groups.invitations.completeGroupInvitationWithEmail, {
          groupId,
          email: "invitee@example.test",
          token: "deleted-reservation",
          invitedByUserId: owner,
          clerkInvitationId: "clerk-invite-1",
          invitationUrl,
        }),
    ).rejects.toThrow("この招待は無効になりました");

    const result = await t.run(async (ctx) => ({
      invitations: await ctx.db.query("groupInvitations").collect(),
      jobs: await ctx.db.query("transactionalEmailJobs").collect(),
    }));
    expect(result).toEqual({ invitations: [], jobs: [] });
  });

  it("同一メールへの再招待で古いpendingをrevokeするときも未送信ジョブを終了する", async () => {
    const t = convexTest(schema, convexTestModules);
    const { groupId } = await seedOwnerGroup(t);
    const oldInvitationId = await t.run((ctx) =>
      ctx.db.insert("groupInvitations", {
        groupId,
        email: "invitee@example.test",
        token: "old-token",
        status: "pending",
        invitedByUserId: owner,
        clerkInvitationId: "clerk-invite-old",
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    const jobId = await insertQueuedGroupInvitationEmailJob(t, "clerk-invite-old");

    await t
      .withIdentity(identity(owner))
      .mutation(internal.groups.invitations.createGroupInvitationRecord, {
        groupId,
        email: "invitee@example.test",
        token: "new-token",
        invitedByUserId: owner,
      });

    const result = await t.run(async (ctx) => ({
      oldInvitation: await ctx.db.get(oldInvitationId),
      job: await ctx.db.get(jobId),
    }));
    expect(result.oldInvitation?.status).toBe("revoked");
    expect(result.job).toMatchObject({ status: "suppressed", errorCode: "invitation_revoked" });
    expect(JSON.stringify(result.job)).not.toContain("secret-ticket");
  });

  it("ownerによる招待取り消しで未送信ジョブを終了し、招待URLを消す", async () => {
    const t = convexTest(schema, convexTestModules);
    const { groupId } = await seedOwnerGroup(t);
    const invitationId = await t.run((ctx) =>
      ctx.db.insert("groupInvitations", {
        groupId,
        email: "invitee@example.test",
        token: "invite-token",
        status: "pending",
        invitedByUserId: owner,
        clerkInvitationId: "clerk-invite-1",
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    const jobId = await insertQueuedGroupInvitationEmailJob(t, "clerk-invite-1");

    await t
      .withIdentity(identity(owner))
      .mutation(internal.groups.invitations.cancelPendingGroupInvitation, { invitationId });

    const result = await t.run(async (ctx) => ({
      invitation: await ctx.db.get(invitationId),
      job: await ctx.db.get(jobId),
    }));
    expect(result.invitation?.status).toBe("revoked");
    expect(result.job).toMatchObject({ status: "suppressed", errorCode: "invitation_revoked" });
    expect(JSON.stringify(result.job)).not.toContain("secret-ticket");
  });

  it("表示名が空でも招待を確定し、payloadに招待者名も招待者メールアドレスも入れない", async () => {
    const t = convexTest(schema, convexTestModules);
    const ownerEmail = "owner-secret@example.test";
    const { groupId, invitationId } = await t.run(async (ctx) => {
      const groupId = await ctx.db.insert("groups", {
        name: "佐藤家",
        status: "active",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("users", {
        userId: owner,
        displayName: "  ",
        email: ownerEmail,
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("groupMembers", {
        groupId,
        userId: owner,
        role: "owner",
        createdAt: 1,
        updatedAt: 1,
      });
      const invitationId = await ctx.db.insert("groupInvitations", {
        groupId,
        email: "invitee@example.test",
        token: "invite-token",
        status: "pending",
        invitedByUserId: owner,
        createdAt: 1,
        updatedAt: 1,
      });
      return { groupId, invitationId };
    });

    await t
      .withIdentity(identity(owner))
      .mutation(internal.groups.invitations.completeGroupInvitationWithEmail, {
        groupId,
        email: "invitee@example.test",
        token: "invite-token",
        invitedByUserId: owner,
        clerkInvitationId: "clerk-invite-1",
        invitationUrl,
      });

    const result = await t.run(async (ctx) => ({
      invitation: await ctx.db.get(invitationId),
      jobs: await ctx.db.query("transactionalEmailJobs").collect(),
    }));
    expect(result.invitation?.clerkInvitationId).toBe("clerk-invite-1");
    expect(result.jobs).toHaveLength(1);
    const payload = JSON.parse(result.jobs[0]?.payloadJson ?? "") as Record<string, unknown>;
    expect(payload).not.toHaveProperty("inviterName");
    expect(JSON.stringify(payload)).not.toContain(ownerEmail);
    expect(JSON.stringify(payload)).not.toContain("undefined");
  });

  it("表示名がメールアドレスならpayloadに招待者名もそのアドレスも入れない", async () => {
    const t = convexTest(schema, convexTestModules);
    const ownerEmail = "owner-secret@example.test";
    const { groupId } = await t.run(async (ctx) => {
      const groupId = await ctx.db.insert("groups", {
        name: "佐藤家",
        status: "active",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("users", {
        userId: owner,
        displayName: " Owner-Secret@Example.Test ",
        email: ownerEmail,
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("groupMembers", {
        groupId,
        userId: owner,
        role: "owner",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("groupInvitations", {
        groupId,
        email: "invitee@example.test",
        token: "invite-token",
        status: "pending",
        invitedByUserId: owner,
        createdAt: 1,
        updatedAt: 1,
      });
      return { groupId };
    });

    await t
      .withIdentity(identity(owner))
      .mutation(internal.groups.invitations.completeGroupInvitationWithEmail, {
        groupId,
        email: "invitee@example.test",
        token: "invite-token",
        invitedByUserId: owner,
        clerkInvitationId: "clerk-invite-email-name",
        invitationUrl,
      });

    const jobs = await t.run((ctx) => ctx.db.query("transactionalEmailJobs").collect());
    expect(jobs).toHaveLength(1);
    const payload = JSON.parse(jobs[0]?.payloadJson ?? "") as Record<string, unknown>;
    expect(payload).not.toHaveProperty("inviterName");
    expect(JSON.stringify(payload)).not.toMatch(/owner-secret@example\.test/i);
  });

  it("受諾済みだった古い招待のretryingジョブも再招待時に終了する", async () => {
    const t = convexTest(schema, convexTestModules);
    const { groupId } = await seedOwnerGroup(t);
    const oldInvitationId = await t.run((ctx) =>
      ctx.db.insert("groupInvitations", {
        groupId,
        email: "invitee@example.test",
        token: "old-accepted-token",
        status: "accepted",
        invitedByUserId: owner,
        clerkInvitationId: "clerk-invite-accepted-old",
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    const jobId = await insertQueuedGroupInvitationEmailJob(
      t,
      "clerk-invite-accepted-old",
      "retrying",
    );

    await t
      .withIdentity(identity(owner))
      .mutation(internal.groups.invitations.createGroupInvitationRecord, {
        groupId,
        email: "invitee@example.test",
        token: "new-token",
        invitedByUserId: owner,
      });

    const result = await t.run(async (ctx) => ({
      oldInvitation: await ctx.db.get(oldInvitationId),
      job: await ctx.db.get(jobId),
    }));
    expect(result.oldInvitation?.status).toBe("revoked");
    expect(result.job).toMatchObject({ status: "suppressed", errorCode: "invitation_revoked" });
    expect(JSON.stringify(result.job)).not.toContain("secret-ticket");
  });

  it("memberは招待確定mutationを呼べず、ジョブも作られない", async () => {
    const t = convexTest(schema, convexTestModules);
    const { groupId } = await seedOwnerGroup(t);
    const member = "https://issuer.example|member";
    await t.run(async (ctx) => {
      await ctx.db.insert("users", {
        userId: member,
        displayName: "メンバー",
        activeGroupId: groupId,
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("groupMembers", {
        groupId,
        userId: member,
        role: "member",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("groupInvitations", {
        groupId,
        email: "invitee@example.test",
        token: "invite-token",
        status: "pending",
        invitedByUserId: member,
        createdAt: 1,
        updatedAt: 1,
      });
    });

    await expect(
      t
        .withIdentity(identity(member))
        .mutation(internal.groups.invitations.completeGroupInvitationWithEmail, {
          groupId,
          email: "invitee@example.test",
          token: "invite-token",
          invitedByUserId: member,
          clerkInvitationId: "clerk-invite-1",
          invitationUrl,
        }),
    ).rejects.toThrow("グループオーナーのみ実行できます");
    const jobs = await t.run((ctx) => ctx.db.query("transactionalEmailJobs").collect());
    expect(jobs).toEqual([]);
  });
});

describe("system admin によるグループ招待取り消し", () => {
  it("未送信の group_invitation ジョブを終了し、招待URLを消す", async () => {
    const t = convexTest(schema, convexTestModules);
    const seeded = await t.run(async (ctx) => {
      const adminUserId = await ctx.db.insert("users", {
        userId: "admin",
        displayName: "管理者",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("systemAdmins", {
        userId: adminUserId,
        status: "active",
        createdAt: 1,
        updatedAt: 1,
        grantedAt: 1,
        grantReason: "test",
      });
      const groupId = await ctx.db.insert("groups", {
        name: "佐藤家",
        status: "active",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("users", {
        userId: owner,
        displayName: "佐藤太郎",
        email: "owner@example.test",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("groupMembers", {
        groupId,
        userId: owner,
        role: "owner",
        createdAt: 1,
        updatedAt: 1,
      });
      const invitationId = await ctx.db.insert("groupInvitations", {
        groupId,
        email: "invitee@example.test",
        token: "invite-token",
        status: "pending",
        invitedByUserId: owner,
        clerkInvitationId: "clerk-invite-1",
        createdAt: 1,
        updatedAt: 1,
      });
      return { groupId, invitationId };
    });
    const jobId = await insertQueuedGroupInvitationEmailJob(t, "clerk-invite-1");

    await t
      .withIdentity(identity("admin"))
      .mutation(internal.systemAdminPendingInvitation.completePendingInvitation, {
        groupId: seeded.groupId as Id<"groups">,
        invitationId: seeded.invitationId,
        reason: "誤招待の取消",
        expectedClerkInvitationId: "clerk-invite-1",
      });

    const job = await t.run((ctx) => ctx.db.get(jobId));
    expect(job).toMatchObject({ status: "suppressed", errorCode: "invitation_revoked" });
    expect(JSON.stringify(job)).not.toContain("secret-ticket");
  });
});
