import { api } from "../../../../convex/_generated/api";
import { getFunctionName } from "convex/server";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  useActionMock,
  useMutationMock,
  useQueryMock,
  useReverificationMock,
  isReverificationCancelledErrorMock,
} = vi.hoisted(() => ({
  useActionMock: vi.fn(),
  useMutationMock: vi.fn(),
  useQueryMock: vi.fn(),
  useReverificationMock: vi.fn(),
  isReverificationCancelledErrorMock: vi.fn(),
}));
vi.mock("convex/react", () => ({
  useAction: useActionMock,
  useMutation: useMutationMock,
  useQuery: useQueryMock,
}));
vi.mock("@clerk/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@clerk/react")>()),
  useAuth: () => ({ getToken: async () => "test-session-token" }),
  useReverification: useReverificationMock,
}));
vi.mock("@clerk/react/errors", () => ({
  isReverificationCancelledError: isReverificationCancelledErrorMock,
}));

import { SystemAdminManagementPage } from "./SystemAdminManagementPage";

describe("SystemAdminManagementPage", () => {
  const actionMock = vi.fn();
  const grantMock = vi.fn();
  const revokeMock = vi.fn();

  beforeEach(() => {
    useReverificationMock.mockImplementation((fetcher: unknown) => fetcher);
    isReverificationCancelledErrorMock.mockReturnValue(false);
    grantMock.mockReset().mockResolvedValue({ status: "active", regranted: false });
    actionMock.mockResolvedValue({
      page: [
        {
          id: "target-doc",
          userId: "target-user",
          displayName: "対象ユーザー",
          email: "target@example.test",
          activeGroupId: null,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      isDone: true,
      continueCursor: "",
    });
    useActionMock.mockImplementation((reference: Parameters<typeof getFunctionName>[0]) => {
      const name = getFunctionName(reference);
      if (name.endsWith(":grantSystemAdmin")) return grantMock;
      if (name.endsWith(":revokeSystemAdmin")) return revokeMock;
      return actionMock;
    });
    useQueryMock.mockImplementation((reference: unknown) => {
      if (reference === api.systemAdmins.getMySystemAdminContext) {
        return { status: "active", environment: "preview", userId: "owner-doc" };
      }
      return {
        page: [
          {
            id: "admin-doc",
            targetUserId: "owner-doc",
            displayName: "管理者",
            email: "owner@example.test",
            status: "active",
            grantedAt: 1,
            createdAt: 1,
            updatedAt: 1,
            isSelf: true,
          },
        ],
        isDone: true,
        continueCursor: "",
      };
    });
  });

  it("既存ユーザー候補を選び、理由付き付与を実行できる", async () => {
    const user = userEvent.setup();
    render(<SystemAdminManagementPage />);
    await user.type(screen.getByRole("textbox", { name: "付与対象を検索" }), "対象");
    await user.click(screen.getByRole("button", { name: "候補を検索" }));
    await user.click(await screen.findByRole("button", { name: "このユーザーに管理者権限を付与" }));
    await user.type(screen.getByRole("textbox", { name: "操作理由" }), "運用委任");
    await user.click(screen.getByRole("button", { name: "付与する" }));
    expect(grantMock).toHaveBeenCalledWith({
      targetUserId: "target-doc",
      reason: "運用委任",
      sessionToken: "test-session-token",
    });
  });

  it("本人確認キャンセル時は実行せず、理由入力を残して案内する", async () => {
    const user = userEvent.setup();
    useReverificationMock.mockImplementation(() => async () => {
      throw new Error("reverification cancelled");
    });
    isReverificationCancelledErrorMock.mockReturnValue(true);
    render(<SystemAdminManagementPage />);
    await user.click(screen.getByRole("button", { name: "候補を検索" }));
    await user.click(await screen.findByRole("button", { name: "このユーザーに管理者権限を付与" }));
    await user.type(screen.getByRole("textbox", { name: "操作理由" }), "運用委任");
    await user.click(screen.getByRole("button", { name: "付与する" }));

    expect(await screen.findByText(/本人確認を完了できなかったため/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "操作理由" })).toHaveValue("運用委任");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(grantMock).not.toHaveBeenCalled();
  });

  it("strict再認証ヒントが残った場合も実行済みにせず、理由入力を残して案内する", async () => {
    const user = userEvent.setup();
    grantMock.mockResolvedValue({
      clerk_error: {
        type: "forbidden",
        reason: "reverification-error",
        metadata: { reverification: "strict" },
      },
    });
    render(<SystemAdminManagementPage />);
    await user.click(screen.getByRole("button", { name: "候補を検索" }));
    await user.click(await screen.findByRole("button", { name: "このユーザーに管理者権限を付与" }));
    await user.type(screen.getByRole("textbox", { name: "操作理由" }), "運用委任");
    await user.click(screen.getByRole("button", { name: "付与する" }));

    expect(await screen.findByText(/本人確認を完了できなかったため/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "操作理由" })).toHaveValue("運用委任");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("検索条件が未入力でも付与候補を検索する", async () => {
    const user = userEvent.setup();
    render(<SystemAdminManagementPage />);

    expect(screen.getByRole("button", { name: "候補を検索" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "候補を検索" }));

    expect(await screen.findByText("対象ユーザー")).toBeInTheDocument();
    expect(actionMock).toHaveBeenCalledWith({
      queryType: "displayName",
      query: "",
      paginationOpts: { numItems: 10, cursor: null },
    });
  });

  it("付与候補と管理者一覧を台帳行のlistで示し、枠付きPaperで囲わない", async () => {
    const user = userEvent.setup();
    const { container } = render(<SystemAdminManagementPage />);

    await user.click(screen.getByRole("button", { name: "候補を検索" }));
    const candidateList = await screen.findByRole("list", { name: "管理者付与候補" });
    expect(within(candidateList).getAllByRole("listitem")).toHaveLength(1);
    expect(
      within(candidateList).getByRole("heading", { level: 4, name: "対象ユーザー" }),
    ).toBeInTheDocument();

    const adminList = screen.getByRole("list", { name: "管理者一覧" });
    expect(within(adminList).getAllByRole("listitem")).toHaveLength(1);
    expect(
      within(adminList).getByRole("heading", { level: 4, name: "管理者" }),
    ).toBeInTheDocument();
    expect(container.querySelector(".MuiPaper-root:not(.MuiAlert-root)")).toBeNull();
  });

  it("自分自身の剥奪を常時無効化する", () => {
    render(<SystemAdminManagementPage />);
    expect(screen.getByRole("button", { name: "管理者権限を剥奪" })).toBeDisabled();
    expect(screen.getByText("自分自身は剥奪できません。")).toBeInTheDocument();
  });
});
