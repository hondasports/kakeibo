import { getFunctionName } from "convex/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getDetail, operate } = vi.hoisted(() => ({ getDetail: vi.fn(), operate: vi.fn() }));
vi.mock("convex/react", () => ({
  useAction: (reference: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(reference).endsWith(":getGroupDetail") ? getDetail : operate,
  useMutation: () => operate,
}));
vi.mock("@clerk/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@clerk/react")>()),
  useAuth: () => ({ getToken: async () => "test-session-token" }),
  useReverification: (fetcher: unknown) => fetcher,
}));

import { SystemAdminGroupDetailPage } from "./SystemAdminGroupDetailPage";

function groupDetail(members: { displayName: string | null; email: string | null }[]) {
  return {
    id: "group-1",
    name: "家計A",
    status: "active",
    environment: "preview",
    members: members.map((member, index) => ({
      userDocumentId: `user-doc-${index}`,
      userId: `user-${index}`,
      role: "member" as const,
      ...member,
    })),
    invitations: [],
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/admin/groups/group-1"]}>
      <Routes>
        <Route path="/admin/groups/:groupId" element={<SystemAdminGroupDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("SystemAdminGroupDetailPage の利用者表示", () => {
  beforeEach(() => {
    getDetail.mockReset();
    operate.mockReset();
    operate.mockResolvedValue(undefined);
  });

  it("表示名が無い所属メンバーはメールアドレスで示し、同じメールアドレスを別の行に重ねない", async () => {
    getDetail.mockResolvedValue(groupDetail([{ displayName: null, email: "member@example.test" }]));
    renderPage();

    const row = (await screen.findByRole("heading", { level: 4, name: "member@example.test" }))
      .parentElement as HTMLElement;
    expect(row).not.toBeNull();
    expect(within(row).getByText("メンバー")).toBeInTheDocument();
    expect(within(row).queryByText(/\/ /)).not.toBeInTheDocument();
  });

  it("表示名もメールアドレスも無い所属メンバーは既定のラベルとメール未登録で示す", async () => {
    getDetail.mockResolvedValue(groupDetail([{ displayName: null, email: null }]));
    renderPage();

    expect(await screen.findByRole("heading", { level: 4, name: "ユーザー" })).toBeInTheDocument();
    expect(screen.getByText("email未登録 / メンバー")).toBeInTheDocument();
  });

  it("owner不在の復旧は、表示名が無い対象をメールアドレスで示して完了文言にも使う", async () => {
    const user = userEvent.setup();
    getDetail.mockResolvedValue(groupDetail([{ displayName: null, email: "member@example.test" }]));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "member@example.testをownerへ" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("対象: member@example.test")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("復旧理由"), "owner不在のため");
    await user.click(within(dialog).getByRole("button", { name: "復旧する" }));

    expect(
      await screen.findByText("「member@example.test」をownerへ復旧しました（監査ログに記録済み）"),
    ).toBeInTheDocument();
  });

  it("所属解除の確認と完了文言は、表示名が無い対象をメールアドレスで示す", async () => {
    const user = userEvent.setup();
    getDetail.mockResolvedValue(groupDetail([{ displayName: null, email: "member@example.test" }]));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "グループから外す" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(/^.*member@example\.test（user document: user-doc-0）/);
    expect(dialog).not.toHaveTextContent("member@example.test（member@example.test）");
    await user.type(within(dialog).getByLabelText("操作理由"), "退会の申し出");
    await user.click(within(dialog).getByRole("button", { name: "実行する" }));

    expect(
      await screen.findByText(
        "「member@example.test」を「家計A」から外しました（監査ログに記録済み。家計データは変更していません）",
      ),
    ).toBeInTheDocument();
  });
});
