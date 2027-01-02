import { getFunctionName } from "convex/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createConvexClientError } from "../../../test/convexClientError";

const { getDetail, operate } = vi.hoisted(() => ({ getDetail: vi.fn(), operate: vi.fn() }));
vi.mock("convex/react", () => ({
  useAction: (reference: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(reference).endsWith(":systemAdminMembershipOperation") ? operate : getDetail,
  useMutation: () => operate,
}));
vi.mock("@clerk/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@clerk/react")>()),
  useAuth: () => ({ getToken: async () => "test-session-token" }),
  useReverification: (fetcher: unknown) => fetcher,
}));

import { SystemAdminUserDetailPage } from "./SystemAdminUserDetailPage";

describe("SystemAdminUserDetailPage", () => {
  it("本人へのactive設定が拒否された理由をダイアログに表示する", async () => {
    const user = userEvent.setup();
    const message = "自分自身の所属追加・移動・activeグループ設定はできません";
    getDetail.mockResolvedValue({
      id: "admin-doc",
      userId: "admin",
      displayName: "管理者",
      email: null,
      activeGroupId: null,
      environment: "preview",
      memberships: [{ groupId: "group-a", groupName: "A", role: "member" }],
      invitations: [],
    });
    operate.mockRejectedValue(createConvexClientError(message));
    render(
      <MemoryRouter initialEntries={["/admin/users/admin-doc"]}>
        <Routes>
          <Route path="/admin/users/:userId" element={<SystemAdminUserDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: "activeに設定" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("操作理由"), "所属先を選択");
    await user.click(within(dialog).getByRole("button", { name: "実行する" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(message);
    expect(within(dialog).getByRole("button", { name: "戻る" })).toBeEnabled();
    expect(operate).toHaveBeenCalledWith({
      targetUserId: "admin-doc",
      operation: "set_active",
      sourceGroupId: undefined,
      targetGroupId: "group-a",
      reason: "所属先を選択",
      sessionToken: "test-session-token",
    });
    expect(screen.queryByText(/操作を完了しました/)).not.toBeInTheDocument();
  });

  it("表示名が空の対象は、確認と完了文言でメールアドレスを使い、同じメールアドレスを重ねない", async () => {
    const user = userEvent.setup();
    getDetail.mockResolvedValue({
      id: "target-doc",
      userId: "target",
      displayName: "",
      email: "target@example.test",
      activeGroupId: null,
      environment: "preview",
      memberships: [{ groupId: "group-a", groupName: "A", role: "member" }],
      invitations: [],
    });
    operate.mockResolvedValue(undefined);
    render(
      <MemoryRouter initialEntries={["/admin/users/target-doc"]}>
        <Routes>
          <Route path="/admin/users/:userId" element={<SystemAdminUserDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: "activeに設定" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("target@example.test（user document: target-doc）");
    expect(dialog).not.toHaveTextContent("target@example.test（target@example.test）");
    await user.type(within(dialog).getByLabelText("操作理由"), "所属先を選択");
    await user.click(within(dialog).getByRole("button", { name: "実行する" }));

    expect(
      await screen.findByText(
        "「target@example.test」のactiveグループを「A」に設定しました（監査ログに記録済み）",
      ),
    ).toBeInTheDocument();
  });
});
