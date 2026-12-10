// @vitest-environment edge-runtime
/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { convexTestModules } from "../test.setup";

const DAY_MS = 24 * 60 * 60 * 1000;
const recipient = "https://issuer.example|recipient";

async function setupAgedInvitation(ageDays: number) {
  vi.useFakeTimers({ toFake: ["Date"] });
  const now = Date.now();
  const t = convexTest(schema, convexTestModules);
  const ids = await t.run(async (ctx) => {
    const groupId = await ctx.db.insert("groups", { name: "招待先", createdAt: 1, updatedAt: 1 });
    await ctx.db.insert("groupMembers", {
      groupId,
      userId: "owner",
      role: "owner",
      createdAt: 1,
      updatedAt: 1,
    });
    const invitationId = await ctx.db.insert("groupInvitations", {
      groupId,
      email: "recipient@example.com",
      token: "expiry-token",
      status: "pending",
      invitedByUserId: "owner",
      createdAt: now - ageDays * DAY_MS,
      updatedAt: 1,
    });
    return { groupId, invitationId };
  });
  const getInvitation = () => t.run((ctx) => ctx.db.get(ids.invitationId));
  return { t, ...ids, getInvitation };
}

const previewArgs = {
  token: "expiry-token",
  acceptedUserId: recipient,
  acceptedEmails: ["recipient@example.com"],
};

describe("招待の7日期限（実トランザクション検証）", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // action は本体mutationの前に settleGroupInvitationExpiry を呼ぶ設計のため、
  // テストも同じ順序で実mutationを呼び、実トランザクションで確定の残り方を検証する。
  // 本体mutation内で patch→throw すると rollback で確定が取り消される（#1686 指摘）。
  const settle = (t: ReturnType<typeof convexTest>) =>
    t.mutation(internal.groups.invitations.settleGroupInvitationExpiry, {
      token: "expiry-token",
    });

  it("期限切れpendingのpreviewは拒否され、拒否後もexpiredへ進んだ状態が残る", async () => {
    const { t, getInvitation } = await setupAgedInvitation(8);
    await settle(t);
    await expect(
      t.mutation(internal.groups.invitations.previewGroupInvitationForVerifiedEmails, previewArgs),
    ).rejects.toThrow("有効期限");
    expect((await getInvitation())?.status).toBe("expired");
  });

  it("期限切れpendingのacceptは拒否され、拒否後もexpiredへ進んだ状態が残る", async () => {
    const { t, getInvitation } = await setupAgedInvitation(8);
    await settle(t);
    await expect(
      t.mutation(internal.groups.invitations.acceptGroupInvitationForVerifiedEmails, {
        ...previewArgs,
        switchActiveGroup: true,
      }),
    ).rejects.toThrow("有効期限");
    expect((await getInvitation())?.status).toBe("expired");
  });

  it("期限内ならsettleは状態を変えず、期限超過ならexpiredへ進める", async () => {
    const { t, invitationId, getInvitation } = await setupAgedInvitation(6);
    await settle(t);
    expect((await getInvitation())?.status).toBe("pending");
    // 期限を超えさせてから再度settleするとexpiredへ進む
    const future = Date.now() + 2 * DAY_MS;
    vi.setSystemTime(future);
    await settle(t);
    expect((await getInvitation())?.status).toBe("expired");
    void invitationId;
  });

  it("期限内のpreviewは従来どおり成功する", async () => {
    const { t, getInvitation } = await setupAgedInvitation(6);
    const preview = await t.mutation(
      internal.groups.invitations.previewGroupInvitationForVerifiedEmails,
      previewArgs,
    );
    expect(preview).toMatchObject({ groupName: "招待先" });
    expect((await getInvitation())?.status).toBe("pending");
  });
});
