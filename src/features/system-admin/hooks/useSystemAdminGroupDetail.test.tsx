import { getFunctionName } from "convex/server";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
