import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ADMIN_REAUTHENTICATION_FAILED_CODE } from "../../../../lib/domain/systemAdmin/reverification";

const { useActionMock, useMutationMock } = vi.hoisted(() => ({
  useActionMock: vi.fn(),
  useMutationMock: vi.fn(),
}));

vi.mock("convex/react", () => ({
  useAction: useActionMock,
  useMutation: useMutationMock,
}));
vi.mock("@clerk/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@clerk/react")>()),
  useAuth: () => ({ getToken: async () => "test-session-token" }),
  useReverification: (fetcher: unknown) => fetcher,
}));

import { useSystemAdminGroupDetail } from "./useSystemAdminGroupDetail";
import { SYSTEM_ADMIN_REVERIFICATION_GUIDANCE } from "./useSystemAdminReverifiedAction";

const member = (
  userDocumentId: string,
  displayName: string | null,
  email: string | null = null,
) => ({
  userDocumentId,
  userId: userDocumentId,
  displayName,
  email,
  role: "owner" as const,
});

describe("useSystemAdminGroupDetail", () => {
  const getGroupDetailMock = vi.fn();
  const roleOperateMock = vi.fn();

  beforeEach(() => {
    getGroupDetailMock.mockResolvedValue({
      id: "g1",
      name: "グループ",
      status: "active",
      environment: "preview",
      members: [],
      invitations: [],
    });
    roleOperateMock.mockResolvedValue(undefined);
    useActionMock.mockImplementation((reference: Parameters<typeof getFunctionName>[0]) => {
      const name = getFunctionName(reference);
      if (name.endsWith(":systemAdminRoleOperation")) return roleOperateMock;
      return getGroupDetailMock;
    });
  });

  it("owner付替えの完了メッセージは付替元→付替先を示す", async () => {
    const { result } = renderHook(() => useSystemAdminGroupDetail("g1"));
    await waitFor(() => expect(result.current.detail).not.toBeUndefined());

    act(() => {
      result.current.requestRoleChange(member("new-owner-doc", "新オーナー"), "owner_transfer");
      result.current.selectRoleSource(member("old-owner-doc", "旧オーナー"));
    });
    await act(async () => {
      await result.current.executeRoleOperation("委任");
    });

    expect(roleOperateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: "transfer_owner",
        targetUserId: "new-owner-doc",
        sourceOwnerUserId: "old-owner-doc",
      }),
    );
    expect(result.current.success).toBe(
      "「旧オーナー」から「新オーナー」へownerを付け替えました（監査ログに記録済み）",
    );
  });

  it("role変更の完了メッセージは対象と新roleを示す", async () => {
    const { result } = renderHook(() => useSystemAdminGroupDetail("g1"));
    await waitFor(() => expect(result.current.detail).not.toBeUndefined());

    act(() => {
      result.current.requestRoleChange(member("member-doc", "メンバー"), "role_change", "owner");
    });
    await act(async () => {
      await result.current.executeRoleOperation("権限調整");
    });

    expect(result.current.success).toBe(
      "「メンバー」のroleをオーナーに変更しました（監査ログに記録済み）",
    );
  });

  it("完了メッセージは、表示名が無ければメールアドレスで、どちらも無ければ既定のラベルで対象を示す", async () => {
    const { result } = renderHook(() => useSystemAdminGroupDetail("g1"));
    await waitFor(() => expect(result.current.detail).not.toBeUndefined());

    act(() => {
      result.current.requestRoleChange(
        member("new-owner-doc", null, "new@example.test"),
        "owner_transfer",
      );
      result.current.selectRoleSource(member("old-owner-doc", null));
    });
    await act(async () => {
      await result.current.executeRoleOperation("委任");
    });
    expect(result.current.success).toBe(
      "「ユーザー」から「new@example.test」へownerを付け替えました（監査ログに記録済み）",
    );

    act(() => {
      result.current.requestRoleChange(
        member("member-doc", "  ", "member@example.test"),
        "role_change",
        "member",
      );
    });
    await act(async () => {
      await result.current.executeRoleOperation("権限調整");
    });
    expect(result.current.success).toBe(
      "「member@example.test」のroleをメンバーに変更しました（監査ログに記録済み）",
    );
  });
});

const strictReverificationHint = {
  clerk_error: {
    type: "forbidden",
    reason: "reverification-error",
    metadata: { reverification: "strict" },
  },
};

describe("useSystemAdminGroupDetail の操作の束ね", () => {
  const getGroupDetailMock = vi.fn();
  const membershipOperateMock = vi.fn();
  const invitationRevokeMock = vi.fn();
  const recoverOwnerlessMock = vi.fn();
  const roleOperateMock = vi.fn();

  const target = { ...member("target-doc", "対象メンバー"), userId: "target-user" };
  const invitation = {
    id: "invitation-1",
    email: "invitee@example.test",
    status: "pending",
    createdAt: 0,
  };

  beforeEach(() => {
    for (const mock of [
      getGroupDetailMock,
      membershipOperateMock,
      invitationRevokeMock,
      recoverOwnerlessMock,
      roleOperateMock,
    ]) {
      mock.mockReset();
      mock.mockResolvedValue(undefined);
    }
    getGroupDetailMock.mockResolvedValue({
      id: "g1",
      name: "家計グループ",
      status: "active",
      environment: "preview",
      members: [target],
      invitations: [invitation],
    });
    // 参照ごとに別のmockを返し、別の操作へすり替わると呼び出し先が変わって気付けるようにする
    const actionsByName: Record<string, typeof getGroupDetailMock> = {
      "systemAdminSearch:getGroupDetail": getGroupDetailMock,
      "systemAdminWriteActions:systemAdminMembershipOperation": membershipOperateMock,
      "systemAdminPendingInvitationAction:systemAdminPendingInvitationRevoke": invitationRevokeMock,
      "systemAdminWriteActions:recoverOwnerlessGroup": recoverOwnerlessMock,
      "systemAdminWriteActions:systemAdminRoleOperation": roleOperateMock,
    };
    useActionMock.mockImplementation((reference: Parameters<typeof getFunctionName>[0]) => {
      const action = actionsByName[getFunctionName(reference)];
      if (!action) throw new Error(`unexpected action: ${getFunctionName(reference)}`);
      return action;
    });
  });

  async function renderLoaded() {
    const view = renderHook(() => useSystemAdminGroupDetail("g1"));
    await waitFor(() => expect(view.result.current.detail).toBeTruthy());
    expect(getGroupDetailMock).toHaveBeenCalledTimes(1);
    return view;
  }

  describe("メンバー解除", () => {
    it("remove操作で対象・グループ・理由を送り、成功メッセージを出して再読込する", async () => {
      const { result } = await renderLoaded();
      act(() => result.current.requestRemove(target));
      expect(result.current.dialogMember).toBe(target);

      await act(async () => {
        await result.current.executeRemove("退会の依頼");
      });

      expect(membershipOperateMock).toHaveBeenCalledTimes(1);
      expect(membershipOperateMock).toHaveBeenCalledWith({
        targetUserId: "target-doc",
        operation: "remove",
        sourceGroupId: "g1",
        reason: "退会の依頼",
        sessionToken: "test-session-token",
      });
      expect(result.current.success).toBe(
        "「対象メンバー」を「家計グループ」から外しました（監査ログに記録済み。家計データは変更していません）",
      );
      expect(result.current.dialogMember).toBeNull();
      expect(getGroupDetailMock).toHaveBeenCalledTimes(2);
      expect(invitationRevokeMock).not.toHaveBeenCalled();
      expect(recoverOwnerlessMock).not.toHaveBeenCalled();
      expect(roleOperateMock).not.toHaveBeenCalled();
    });

    it("strictな再認証ヒントが返ったら成功扱いにせず、ダイアログを残して案内を出す", async () => {
      membershipOperateMock.mockResolvedValue(strictReverificationHint);
      const { result } = await renderLoaded();
      act(() => result.current.requestRemove(target));

      await act(async () => {
        await result.current.executeRemove("退会の依頼");
      });

      expect(result.current.operationError).toBe(SYSTEM_ADMIN_REVERIFICATION_GUIDANCE);
      expect(result.current.success).toBe("");
      expect(result.current.dialogMember).toBe(target);
      expect(getGroupDetailMock).toHaveBeenCalledTimes(1);
    });

    it("再認証失敗は案内、それ以外の失敗は原因の文言を出し、どちらもダイアログを残す", async () => {
      const { result } = await renderLoaded();
      act(() => result.current.requestRemove(target));

      membershipOperateMock.mockRejectedValueOnce(
        new ConvexError({ code: SYSTEM_ADMIN_REAUTHENTICATION_FAILED_CODE }),
      );
      await act(async () => {
        await result.current.executeRemove("退会の依頼");
      });
      expect(result.current.operationError).toBe(SYSTEM_ADMIN_REVERIFICATION_GUIDANCE);

      membershipOperateMock.mockRejectedValueOnce(new Error("最後のownerは外せません"));
      await act(async () => {
        await result.current.executeRemove("退会の依頼");
      });
      expect(result.current.operationError).toBe("最後のownerは外せません");
      expect(result.current.success).toBe("");
      expect(result.current.dialogMember).toBe(target);
      expect(getGroupDetailMock).toHaveBeenCalledTimes(1);
    });
  });

  describe("招待取消", () => {
    it("対象のグループ・招待・理由を送り、成功メッセージを出して再読込する", async () => {
      const { result } = await renderLoaded();
      act(() => result.current.requestRevokeInvitation(invitation));
      expect(result.current.invitationTarget).toBe(invitation);

      await act(async () => {
        await result.current.executeRevokeInvitation("誤招待");
      });

      expect(invitationRevokeMock).toHaveBeenCalledTimes(1);
      expect(invitationRevokeMock).toHaveBeenCalledWith({
        groupId: "g1",
        invitationId: "invitation-1",
        reason: "誤招待",
        sessionToken: "test-session-token",
      });
      expect(result.current.success).toBe(
        "「invitee@example.test」への招待を取り消しました（監査ログに記録済み。ユーザーや家計データは変更していません）",
      );
      expect(result.current.invitationTarget).toBeNull();
      expect(getGroupDetailMock).toHaveBeenCalledTimes(2);
      expect(membershipOperateMock).not.toHaveBeenCalled();
    });

    it("strictな再認証ヒントが返ったら成功扱いにせず、対象を残して案内を出す", async () => {
      invitationRevokeMock.mockResolvedValue(strictReverificationHint);
      const { result } = await renderLoaded();
      act(() => result.current.requestRevokeInvitation(invitation));

      await act(async () => {
        await result.current.executeRevokeInvitation("誤招待");
      });

      expect(result.current.invitationError).toBe(SYSTEM_ADMIN_REVERIFICATION_GUIDANCE);
      expect(result.current.success).toBe("");
      expect(result.current.invitationTarget).toBe(invitation);
      expect(getGroupDetailMock).toHaveBeenCalledTimes(1);
    });

    it("失敗時は原因の文言を出し、対象を残す", async () => {
      invitationRevokeMock.mockRejectedValue(new Error("すでに承諾されています"));
      const { result } = await renderLoaded();
      act(() => result.current.requestRevokeInvitation(invitation));

      await act(async () => {
        await result.current.executeRevokeInvitation("誤招待");
      });

      expect(result.current.invitationError).toBe("すでに承諾されています");
      expect(result.current.success).toBe("");
      expect(result.current.invitationTarget).toBe(invitation);
      expect(getGroupDetailMock).toHaveBeenCalledTimes(1);
    });
  });

  describe("owner不在の復旧", () => {
    it("対象・グループ・理由を送り、成功メッセージを出して再読込する", async () => {
      const { result } = await renderLoaded();
      act(() => result.current.requestRecovery(target));
      act(() => result.current.setRecoveryReason("  owner不在のため  "));

      await act(async () => {
        await result.current.executeRecovery();
      });

      expect(recoverOwnerlessMock).toHaveBeenCalledTimes(1);
      expect(recoverOwnerlessMock).toHaveBeenCalledWith({
        groupId: "g1",
        targetUserId: "target-doc",
        reason: "owner不在のため",
        sessionToken: "test-session-token",
      });
      expect(result.current.success).toBe(
        "「対象メンバー」をownerへ復旧しました（監査ログに記録済み）",
      );
      expect(result.current.recoveryTarget).toBeNull();
      expect(getGroupDetailMock).toHaveBeenCalledTimes(2);
      expect(roleOperateMock).not.toHaveBeenCalled();
    });

    it("理由が空なら何も送らない", async () => {
      const { result } = await renderLoaded();
      act(() => result.current.requestRecovery(target));
      act(() => result.current.setRecoveryReason("   "));

      await act(async () => {
        await result.current.executeRecovery();
      });

      expect(recoverOwnerlessMock).not.toHaveBeenCalled();
      expect(result.current.recoveryTarget).toBe(target);
    });

    it("strictな再認証ヒントが返ったら成功扱いにせず、入力を残して案内を出す", async () => {
      recoverOwnerlessMock.mockResolvedValue(strictReverificationHint);
      const { result } = await renderLoaded();
      act(() => result.current.requestRecovery(target));
      act(() => result.current.setRecoveryReason("owner不在のため"));

      await act(async () => {
        await result.current.executeRecovery();
      });

      expect(result.current.recoveryError).toBe(SYSTEM_ADMIN_REVERIFICATION_GUIDANCE);
      expect(result.current.success).toBe("");
      expect(result.current.recoveryTarget).toBe(target);
      expect(result.current.recoveryReason).toBe("owner不在のため");
      expect(getGroupDetailMock).toHaveBeenCalledTimes(1);
    });

    it("失敗時は原因の文言を出し、対象と入力を残す", async () => {
      recoverOwnerlessMock.mockRejectedValue(new Error("ownerが存在します"));
      const { result } = await renderLoaded();
      act(() => result.current.requestRecovery(target));
      act(() => result.current.setRecoveryReason("owner不在のため"));

      await act(async () => {
        await result.current.executeRecovery();
      });

      expect(result.current.recoveryError).toBe("ownerが存在します");
      expect(result.current.success).toBe("");
      expect(result.current.recoveryTarget).toBe(target);
      expect(result.current.recoveryReason).toBe("owner不在のため");
      expect(getGroupDetailMock).toHaveBeenCalledTimes(1);
    });
  });
});
