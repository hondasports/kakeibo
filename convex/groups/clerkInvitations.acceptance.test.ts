import { getFunctionName } from "convex/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionCtx } from "../_generated/server";
import { acceptInvitation, previewInvitation } from "./clerkInvitations";
import { createIdentity } from "./testHelpers";

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("../../lib/convex/groups/clerkInvitationLib/inviteActions", () => ({
  getClerkClient: () => ({ users: { getUser } }),
  inviteMemberHandler: vi.fn(),
  cancelPendingGroupInvitationHandler: vi.fn(),
}));

function setup(authenticated = true) {
  const ctx = {
    auth: {
      getUserIdentity: vi
        .fn()
        .mockResolvedValue(
          authenticated ? createIdentity("recipient", "primary@example.test") : null,
        ),
    },
    runQuery: vi.fn().mockResolvedValue(null),
    runMutation: vi.fn().mockImplementation((fn: unknown) => {
      // preview は mutation 化済みで preview オブジェクトを返し、受諾は groupId を返す
      if (getFunctionName(fn as never).includes("previewGroupInvitation")) {
        return Promise.resolve({
          groupId: "group-new",
          groupName: "招待先",
          activeGroupId: null,
          activeGroupName: null,
          isExistingMember: false,
          invitedByName: null,
          recipientEmail: "secondary@example.test",
        });
      }
      return Promise.resolve("group-new");
    }),
  };
  return { ctx, actionCtx: ctx as unknown as ActionCtx };
}

beforeEach(() => {
  getUser.mockReset();
  getUser.mockResolvedValue({
    emailAddresses: [
      {
        id: "verified",
        emailAddress: " Secondary@Example.Test ",
        verification: { status: "verified" },
      },
      {
        id: "unverified",
        emailAddress: "unverified@example.test",
        verification: { status: "unverified" },
      },
    ],
  });
});

describe("Clerk招待の確認と受諾", () => {
  it("確認actionは検証済みメールを照会に使い、preview mutationへ渡す", async () => {
    const { ctx, actionCtx } = setup();
    await expect(
      previewInvitation._handler(actionCtx, { token: "invite-token" }),
    ).resolves.toMatchObject({ groupName: "招待先" });
    expect(getUser).toHaveBeenCalledWith("recipient");
    // preview は期限切れ招待を遅延的に expired へ進めるため mutation 呼び出しになる。
    // 期限確定の settle を本体より先に呼ぶ（rollback 回避、#1686 指摘）。
    expect(getFunctionName(ctx.runMutation.mock.calls[0][0])).toBe(
      "groups/invitations:settleGroupInvitationExpiry",
    );
    expect(getFunctionName(ctx.runMutation.mock.calls[1][0])).toBe(
      "groups/invitations:previewGroupInvitationForVerifiedEmails",
    );
    expect(ctx.runMutation).toHaveBeenCalledWith(expect.anything(), {
      token: "invite-token",
      acceptedUserId: "recipient",
      acceptedEmails: ["secondary@example.test"],
    });
    expect(ctx.runQuery).not.toHaveBeenCalled();
  });

  it.each([previewInvitation, acceptInvitation])("未認証のactionを拒否する", async (action) => {
    const { ctx, actionCtx } = setup(false);
    await expect(action._handler(actionCtx, { token: "invite-token" })).rejects.toThrow(
      "Not authenticated",
    );
    expect(ctx.runQuery).not.toHaveBeenCalled();
    expect(ctx.runMutation).not.toHaveBeenCalled();
    expect(getUser).not.toHaveBeenCalled();
  });

  it("受諾actionは認証主体・検証済みメールと切替同意をmutationへ渡す", async () => {
    const { ctx, actionCtx } = setup();
    await acceptInvitation._handler(actionCtx, {
      token: "invite-token",
      switchActiveGroup: true,
      expectedActiveGroupId: "group-old" as import("../_generated/dataModel").Id<"groups">,
    });
    // upsertUserProfile → settleGroupInvitationExpiry → 本体の順で呼ぶ。
    // 本体mutation内で patch→throw すると rollback で期限確定が取り消されるため、
    // settle を先に呼んで状態を確定させる（#1686 指摘）。
    expect(getFunctionName(ctx.runMutation.mock.calls[0][0])).toBe(
      "users/internal:upsertUserProfile",
    );
    expect(getFunctionName(ctx.runMutation.mock.calls[1][0])).toBe(
      "groups/invitations:settleGroupInvitationExpiry",
    );
    expect(ctx.runMutation.mock.calls[1][1]).toEqual({ token: "invite-token" });
    const [reference, args] = ctx.runMutation.mock.calls[2];
    expect(getFunctionName(reference)).toBe(
      "groups/invitations:acceptGroupInvitationForVerifiedEmails",
    );
    expect(args).toEqual({
      token: "invite-token",
      switchActiveGroup: true,
      expectedActiveGroupId: "group-old",
      acceptedUserId: "recipient",
      acceptedEmails: ["secondary@example.test"],
    });
  });

  it.each([
    {
      label: "大文字と前後の空白",
      email: "  Recipient@Example.Test  ",
      profileEmail: "recipient@example.test",
    },
    { label: "空文字", email: "", profileEmail: undefined },
    { label: "空白のみ", email: "   ", profileEmail: undefined },
    { label: "未設定", email: undefined, profileEmail: undefined },
  ])(
    "$label: identityメールはプロフィール補完に使うが受諾候補には入れない",
    async ({ email, profileEmail }) => {
      const { ctx, actionCtx } = setup();
      const { email: _email, ...identity } = createIdentity("recipient");
      ctx.auth.getUserIdentity.mockResolvedValue({
        ...identity,
        name: "招待先",
        ...(email === undefined ? {} : { email }),
      });
      getUser.mockResolvedValue({ username: "招待先", emailAddresses: [] });

      await acceptInvitation._handler(actionCtx, { token: "invite-token" });

      expect(getFunctionName(ctx.runMutation.mock.calls[0][0])).toBe(
        "users/internal:upsertUserProfile",
      );
      expect(ctx.runMutation.mock.calls[0][1]).toEqual({
        userId: "recipient",
        displayName: "招待先",
        ...(profileEmail === undefined ? {} : { email: profileEmail }),
      });
      expect(getFunctionName(ctx.runMutation.mock.calls[1][0])).toBe(
        "groups/invitations:settleGroupInvitationExpiry",
      );
      expect(getFunctionName(ctx.runMutation.mock.calls[2][0])).toBe(
        "groups/invitations:acceptGroupInvitationForVerifiedEmails",
      );
      expect(ctx.runMutation.mock.calls[2][1]).toEqual({
        token: "invite-token",
        acceptedUserId: "recipient",
        acceptedEmails: [],
      });
    },
  );
});

it.each([previewInvitation, acceptInvitation])(
  "Clerk照会失敗時は照会・受諾へ進まず拒否する",
  async (action) => {
    getUser.mockRejectedValue(new Error("Clerk unavailable"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { ctx, actionCtx } = setup();
    try {
      await expect(action._handler(actionCtx, { token: "invite-token" })).rejects.toThrow(
        "メールアドレスの確認に失敗しました",
      );
      expect(ctx.runQuery).not.toHaveBeenCalled();
      expect(ctx.runMutation).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(expect.any(String), "Error");
    } finally {
      warn.mockRestore();
    }
  },
);

it("identityと同じメールがClerkで未検証なら受諾候補に入れず、検証済みなら入れる", async () => {
  const { ctx, actionCtx } = setup();
  getUser.mockResolvedValue({
    emailAddresses: [
      {
        id: "primary",
        emailAddress: "primary@example.test",
        verification: { status: "unverified" },
      },
    ],
  });
  await previewInvitation._handler(actionCtx, { token: "invite-token" });
  expect(ctx.runMutation).toHaveBeenCalledWith(expect.anything(), {
    token: "invite-token",
    acceptedUserId: "recipient",
    acceptedEmails: [],
  });

  const { ctx: ctx2, actionCtx: actionCtx2 } = setup();
  getUser.mockResolvedValue({
    emailAddresses: [
      {
        id: "primary",
        emailAddress: "primary@example.test",
        verification: { status: "verified" },
      },
    ],
  });
  await previewInvitation._handler(actionCtx2, { token: "invite-token" });
  expect(ctx2.runMutation).toHaveBeenCalledWith(expect.anything(), {
    token: "invite-token",
    acceptedUserId: "recipient",
    acceptedEmails: ["primary@example.test"],
  });
});
