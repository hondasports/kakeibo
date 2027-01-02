import { getFunctionName } from "convex/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createConvexClientError } from "../../../test/convexClientError";

const { actionMocks } = vi.hoisted(() => ({
  actionMocks: {
    getGroupDetail: vi.fn(),
    membershipOperation: vi.fn(),
    invitationRevoke: vi.fn(),
    recoverOwnerless: vi.fn(),
    roleOperation: vi.fn(),
  },
}));

vi.mock("convex/react", () => ({
  useAction: (reference: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(reference);
    const actionsByName: Record<string, (typeof actionMocks)[keyof typeof actionMocks]> = {
      "systemAdminSearch:getGroupDetail": actionMocks.getGroupDetail,
      "systemAdminWriteActions:systemAdminMembershipOperation": actionMocks.membershipOperation,
      "systemAdminPendingInvitationAction:systemAdminPendingInvitationRevoke":
        actionMocks.invitationRevoke,
      "systemAdminWriteActions:recoverOwnerlessGroup": actionMocks.recoverOwnerless,
      "systemAdminWriteActions:systemAdminRoleOperation": actionMocks.roleOperation,
    };
    const action = actionsByName[name];
    if (!action) throw new Error(`unexpected action: ${name}`);
    return action;
  },
}));
vi.mock("@clerk/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@clerk/react")>()),
  useAuth: () => ({ getToken: async () => "test-session-token" }),
  useReverification: (fetcher: unknown) => fetcher,
}));

import { SystemAdminGroupDetailPage } from "./SystemAdminGroupDetailPage";

type Member = {
  userDocumentId: string | null;
  userId: string;
  displayName: string | null;
  email: string | null;
  role: "owner" | "member";
};

const member = (
  name: string,
  role: Member["role"],
  userDocumentId: string | null = `${name}-doc`,
): Member => ({ userDocumentId, userId: `${name}-user`, displayName: name, email: null, role });

const invitation = (id: string, status = "pending") => ({
  id,
  email: `${id}@example.test`,
  status,
  createdAt: 0,
});

function givenDetail(overrides: Record<string, unknown>) {
  actionMocks.getGroupDetail.mockResolvedValue({
    id: "g1",
    name: "家計グループ",
    status: "active",
    environment: "preview",
    members: [],
    invitations: [],
    ...overrides,
  });
}

async function renderPage() {
  render(
    <MemoryRouter initialEntries={["/admin/groups/g1"]}>
      <Routes>
        <Route path="/admin/groups/:groupId" element={<SystemAdminGroupDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { level: 3, name: "家計グループ" });
}

/** 一覧のうち、見出しが name の行だけを対象にする。 */
function rowOf(name: string) {
  const heading = screen.getByRole("heading", { level: 4, name });
  return within(heading.closest("li") as HTMLElement);
}

beforeEach(() => {
  for (const mock of Object.values(actionMocks)) {
    mock.mockReset();
    mock.mockResolvedValue(undefined);
  }
});

describe("SystemAdminGroupDetailPage の操作の結線", () => {
  it("押した行のメンバーを、グループ・理由つきで解除する", async () => {
    const user = userEvent.setup();
    givenDetail({
      members: [
        member("オーナー", "owner"),
        member("メンバーA", "member"),
        member("メンバーB", "member"),
      ],
    });
    await renderPage();

    await user.click(rowOf("メンバーB").getByRole("button", { name: "グループから外す" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/メンバーB（email未登録）/)).toBeInTheDocument();
    expect(within(dialog).getByText(/対象グループ: 家計グループ（g1）/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("操作理由"), "退会の依頼");
    await user.click(within(dialog).getByRole("button", { name: "実行する" }));

    await waitFor(() => expect(actionMocks.membershipOperation).toHaveBeenCalledTimes(1));
    expect(actionMocks.membershipOperation).toHaveBeenCalledWith({
      targetUserId: "メンバーB-doc",
      operation: "remove",
      sourceGroupId: "g1",
      reason: "退会の依頼",
      sessionToken: "test-session-token",
    });
    expect(
      await screen.findByText(/「メンバーB」を「家計グループ」から外しました/),
    ).toBeInTheDocument();
    expect(actionMocks.invitationRevoke).not.toHaveBeenCalled();
    expect(actionMocks.recoverOwnerless).not.toHaveBeenCalled();
  });

  it("押した行の保留中の招待だけを、グループ・理由つきで取り消す", async () => {
    const user = userEvent.setup();
    givenDetail({
      members: [member("オーナー", "owner")],
      invitations: [invitation("first"), invitation("second"), invitation("accepted", "accepted")],
    });
    await renderPage();

    expect(rowOf("accepted@example.test").queryByRole("button")).not.toBeInTheDocument();
    await user.click(
      rowOf("second@example.test").getByRole("button", { name: "保留中の招待を取り消す" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/招待先: second@example.test/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("操作理由"), "誤招待");
    await user.click(within(dialog).getByRole("button", { name: "取り消す" }));

    await waitFor(() => expect(actionMocks.invitationRevoke).toHaveBeenCalledTimes(1));
    expect(actionMocks.invitationRevoke).toHaveBeenCalledWith({
      groupId: "g1",
      invitationId: "second",
      reason: "誤招待",
      sessionToken: "test-session-token",
    });
    expect(
      await screen.findByText(/「second@example.test」への招待を取り消しました/),
    ).toBeInTheDocument();
    expect(actionMocks.membershipOperation).not.toHaveBeenCalled();
  });

  it("有効でないグループでは解除・招待取消を押せず、owner不在でも復旧ボタンを出さない", async () => {
    givenDetail({
      status: "deleting",
      members: [member("メンバーA", "member")],
      invitations: [invitation("first")],
    });
    await renderPage();

    expect(screen.getByText(/状態が「削除中」のため変更できません/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "グループから外す" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "保留中の招待を取り消す" })).toBeDisabled();
    expect(screen.queryByText(/ownerが0人です/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /をownerへ$/ })).not.toBeInTheDocument();
  });

  it("owner不在なら、所属を確認できるmemberごとの復旧ボタンから理由つきで復旧する", async () => {
    const user = userEvent.setup();
    givenDetail({
      members: [
        member("メンバーA", "member"),
        member("メンバーB", "member"),
        member("所属未確認", "member", null),
      ],
    });
    await renderPage();

    expect(screen.getByText(/ownerが0人です/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "所属未確認をownerへ" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "メンバーBをownerへ" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/対象: メンバーB/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("復旧理由"), "owner不在のため");
    await user.click(within(dialog).getByRole("button", { name: "復旧する" }));

    await waitFor(() => expect(actionMocks.recoverOwnerless).toHaveBeenCalledTimes(1));
    expect(actionMocks.recoverOwnerless).toHaveBeenCalledWith({
      groupId: "g1",
      targetUserId: "メンバーB-doc",
      reason: "owner不在のため",
      sessionToken: "test-session-token",
    });
    expect(await screen.findByText(/「メンバーB」をownerへ復旧しました/)).toBeInTheDocument();
    expect(actionMocks.roleOperation).not.toHaveBeenCalled();
  });

  it("復旧の理由は、空白だけなら送れず、前後の空白を除いて送り、失敗したら入力を残す", async () => {
    const user = userEvent.setup();
    givenDetail({ members: [member("メンバーA", "member")] });
    actionMocks.recoverOwnerless.mockRejectedValueOnce(
      createConvexClientError("ownerが存在します"),
    );
    await renderPage();

    await user.click(screen.getByRole("button", { name: "メンバーAをownerへ" }));
    const dialog = screen.getByRole("dialog");
    const reason = within(dialog).getByLabelText("復旧理由");
    const submit = within(dialog).getByRole("button", { name: "復旧する" });
    await user.type(reason, "   ");
    expect(submit).toBeDisabled();

    await user.type(reason, "owner不在のため  ");
    await user.click(submit);

    expect(await within(dialog).findByText("ownerが存在します")).toBeInTheDocument();
    expect(actionMocks.recoverOwnerless).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "owner不在のため" }),
    );
    expect(reason).toHaveValue("   owner不在のため  ");
  });

  it("ownerがいるときは復旧ボタンを出さない", async () => {
    givenDetail({ members: [member("オーナー", "owner"), member("メンバーA", "member")] });
    await renderPage();
    expect(screen.queryByText(/ownerが0人です/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /をownerへ$/ })).not.toBeInTheDocument();
  });

  it("メンバー一覧が打ち切られているときは、owner不在と判断せず復旧ボタンを出さない", async () => {
    givenDetail({ members: [member("メンバーA", "member")], membersTruncated: true });
    await renderPage();
    expect(screen.queryByText(/ownerが0人です/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /をownerへ$/ })).not.toBeInTheDocument();
  });
});
