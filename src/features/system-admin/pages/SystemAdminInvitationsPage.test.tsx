import { getFunctionName } from "convex/server";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createConvexClientError } from "../../../test/convexClientError";

const { useActionMock, useQueryMock } = vi.hoisted(() => ({
  useActionMock: vi.fn(),
  useQueryMock: vi.fn(),
}));
vi.mock("convex/react", () => ({
  useAction: useActionMock,
  useMutation: vi.fn(),
  useQuery: useQueryMock,
}));
vi.mock("@clerk/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@clerk/react")>()),
  useAuth: () => ({ getToken: async () => "test-session-token" }),
  useReverification: (fetcher: unknown) => fetcher,
}));

import { SystemAdminInvitationsPage } from "./SystemAdminInvitationsPage";

const list = vi.fn();
const send = vi.fn();
const revoke = vi.fn();
const resend = vi.fn();

const pendingAdmin = {
  id: "inv_1",
  email: "invitee@example.test",
  status: "pending",
  origin: "system_admin",
  groupName: null,
  createdAt: 1_700_000_000_000,
  expiresAt: 1_700_600_000_000,
  emailStatus: { status: "sent" },
  canResend: true,
  canRevoke: true,
};
const pendingGroup = {
  ...pendingAdmin,
  id: "inv_2",
  email: "group-invitee@example.test",
  origin: "group",
  groupName: "山田家",
  emailStatus: null,
  canResend: false,
};
const accepted = {
  ...pendingAdmin,
  id: "inv_3",
  email: "accepted@example.test",
  status: "accepted",
  origin: "unknown",
  emailStatus: null,
  canResend: false,
  canRevoke: false,
};
const bounced = {
  ...pendingAdmin,
  id: "inv_4",
  email: "bounced@example.test",
  emailStatus: { status: "bounced" },
};

beforeEach(() => {
  for (const mock of [list, send, revoke, resend]) mock.mockReset();
  list.mockResolvedValue({ items: [pendingAdmin, pendingGroup, accepted], totalCount: 3 });
  send.mockResolvedValue({ clerkInvitationId: "inv_new" });
  revoke.mockResolvedValue(null);
  resend.mockResolvedValue({ clerkInvitationId: "inv_1", recreated: false });
  useActionMock.mockImplementation((reference: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(reference);
    if (name.endsWith(":systemAdminServiceInvitationList")) return list;
    if (name.endsWith(":systemAdminServiceInvitationSend")) return send;
    if (name.endsWith(":systemAdminServiceInvitationRevoke")) return revoke;
    return resend;
  });
  useQueryMock.mockReturnValue({ status: "active", environment: "preview", userId: "admin-doc" });
});

describe("SystemAdminInvitationsPage", () => {
  it("招待ごとにClerkの状態・招待元・メールの送信状況を表示する（受入条件2）", async () => {
    const { container } = render(<SystemAdminInvitationsPage />);
    expect(await screen.findByText("invitee@example.test")).toBeInTheDocument();

    expect(screen.getAllByText("招待: 保留中")).toHaveLength(2);
    expect(screen.getByText("招待: 受諾済み")).toBeInTheDocument();
    expect(screen.getByText("メール: 送信済み")).toBeInTheDocument();
    expect(screen.getByText(/招待元: グループ（山田家）/)).toBeInTheDocument();
    expect(screen.getByText(/招待元: 不明（Dashboard作成）/)).toBeInTheDocument();
    expect(screen.getByText("3件中 1〜3件")).toBeInTheDocument();

    const invitationList = screen.getByRole("list", { name: "招待の一覧" });
    expect(within(invitationList).getAllByRole("listitem")).toHaveLength(3);
    expect(
      within(invitationList).getByRole("heading", { level: 4, name: "invitee@example.test" }),
    ).toBeInTheDocument();
    expect(container.querySelector(".MuiPaper-root:not(.MuiAlert-root)")).toBeNull();
  });

  it("再送・取り消しの操作は、できる招待にだけ出す（グループ由来は再送なし、受諾済みは操作なし）", async () => {
    render(<SystemAdminInvitationsPage />);
    await screen.findByText("invitee@example.test");

    expect(
      screen.getByRole("button", {
        name: "invitee@example.testへ招待メールを再送",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "group-invitee@example.testへ招待メールを再送",
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "group-invitee@example.testへの招待を取り消す" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /accepted@example.test/ })).not.toBeInTheDocument();
  });

  it("送信が失敗・バウンスした招待は、取り消されていないことと再送・取り消しの選択肢を示す（受入条件13）", async () => {
    list.mockResolvedValue({ items: [bounced], totalCount: 1 });
    render(<SystemAdminInvitationsPage />);
    expect(await screen.findByText("メール: バウンス")).toBeInTheDocument();
    expect(screen.getByText(/招待は取り消されていません/)).toBeInTheDocument();
    expect(screen.getByText("招待: 保留中")).toBeInTheDocument();
  });

  it("取り消し済みの招待には、メールの状況のチップだけを出し、「取り消されていません」の警告は出さない", async () => {
    list.mockResolvedValue({
      items: [
        {
          ...bounced,
          status: "revoked",
          canResend: false,
          canRevoke: false,
        },
      ],
      totalCount: 1,
    });
    render(<SystemAdminInvitationsPage />);
    expect(await screen.findByText("メール: バウンス")).toBeInTheDocument();
    expect(screen.getByText("招待: 取消済み")).toBeInTheDocument();
    expect(screen.queryByText(/招待は取り消されていません/)).not.toBeInTheDocument();
  });

  it("件数が減って表示中のページが範囲外になったら、最後のページへ戻して取り直す", async () => {
    const user = userEvent.setup();
    list.mockResolvedValue({ items: [pendingAdmin], totalCount: 25 });
    render(<SystemAdminInvitationsPage />);
    await screen.findByText("invitee@example.test");
    list.mockResolvedValue({ items: [pendingAdmin], totalCount: 25 });
    await user.click(screen.getByRole("button", { name: "次へ" }));
    expect(list).toHaveBeenLastCalledWith({ limit: 20, offset: 20 });

    // 2ページ目の最後の1件を取り消した後、20件になった想定（offset=20 は範囲外）
    list.mockImplementation(async ({ offset }: { offset: number }) =>
      offset === 0 ? { items: [pendingAdmin], totalCount: 20 } : { items: [], totalCount: 20 },
    );
    await user.click(
      screen.getByRole("button", { name: "invitee@example.testへの招待を取り消す" }),
    );
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("操作理由"), "整理");
    await user.click(within(dialog).getByRole("button", { name: "取り消す" }));

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ limit: 20, offset: 0 }));
    expect(await screen.findByText("20件中 1〜1件")).toBeInTheDocument();
    expect(screen.queryByText("条件に合う招待はありません。")).not.toBeInTheDocument();
  });

  it("同じ検索条件で「検索」を押しても、一覧を取り直す", async () => {
    const user = userEvent.setup();
    render(<SystemAdminInvitationsPage />);
    await screen.findByText("invitee@example.test");
    expect(list).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "検索" }));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  it("取り消し・再送が失敗したら、Clerk側の状態が変わっていることがあるので一覧を取り直す", async () => {
    const user = userEvent.setup();
    resend.mockRejectedValueOnce(
      createConvexClientError("招待は取り消されました。招待の送信からやり直してください"),
    );
    render(<SystemAdminInvitationsPage />);
    await screen.findByText("invitee@example.test");
    expect(list).toHaveBeenCalledTimes(1);

    await user.click(
      screen.getByRole("button", { name: "invitee@example.testへ招待メールを再送" }),
    );
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("操作理由"), "届かない");
    await user.click(within(dialog).getByRole("button", { name: "再送する" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("やり直してください");
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  it("メールと理由を入れて送ると、招待の戻り先URL付きで送信し、入力を空にして一覧を読み直す（受入条件1）", async () => {
    const user = userEvent.setup();
    render(<SystemAdminInvitationsPage />);
    await screen.findByText("invitee@example.test");

    const submit = screen.getByRole("button", { name: "招待を送る" });
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText("招待するメールアドレス"), "new@example.test");
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText("招待の理由"), "家族を招待");
    await user.click(submit);

    expect(send).toHaveBeenCalledWith({
      email: "new@example.test",
      reason: "家族を招待",
      redirectUrl: `${window.location.origin}/invitations/accept`,
      sessionToken: "test-session-token",
    });
    expect(
      await screen.findByText(
        /new@example.test へ招待を送信しました|「new@example.test」へ招待を送信しました/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("招待するメールアドレス")).toHaveValue("");
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("送信に失敗したら日本語のエラーを表示し、入力を残す（受入条件11）", async () => {
    const user = userEvent.setup();
    send.mockRejectedValue(createConvexClientError("このメールアドレスはすでに登録されています"));
    render(<SystemAdminInvitationsPage />);
    await screen.findByText("invitee@example.test");

    await user.type(screen.getByLabelText("招待するメールアドレス"), "member@example.test");
    await user.type(screen.getByLabelText("招待の理由"), "招待");
    await user.click(screen.getByRole("button", { name: "招待を送る" }));

    expect(
      await screen.findByText("このメールアドレスはすでに登録されています"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("招待するメールアドレス")).toHaveValue("member@example.test");
    expect(list).toHaveBeenCalledTimes(1);
  });

  it("取り消しは理由を入れて確定し、成功後に一覧を読み直す", async () => {
    const user = userEvent.setup();
    render(<SystemAdminInvitationsPage />);
    await screen.findByText("invitee@example.test");

    await user.click(
      screen.getByRole("button", { name: "invitee@example.testへの招待を取り消す" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/招待先: invitee@example.test/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "取り消す" })).toBeDisabled();
    await user.type(within(dialog).getByLabelText("操作理由"), "誤送信");
    await user.click(within(dialog).getByRole("button", { name: "取り消す" }));

    expect(revoke).toHaveBeenCalledWith({
      invitationId: "inv_1",
      reason: "誤送信",
      sessionToken: "test-session-token",
    });
    expect(await screen.findByText(/への招待を取り消しました/)).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("再送は理由を入れて確定し、失敗したらダイアログ内にエラーを出して開いたままにする", async () => {
    const user = userEvent.setup();
    resend.mockRejectedValueOnce(createConvexClientError("招待メールを再送できませんでした"));
    render(<SystemAdminInvitationsPage />);
    await screen.findByText("invitee@example.test");

    await user.click(
      screen.getByRole("button", { name: "invitee@example.testへ招待メールを再送" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(
        /招待のリンクが変わる場合があり、その場合は以前に送ったメールのリンクは使えなくなります/,
      ),
    ).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("操作理由"), "届かない");
    await user.click(within(dialog).getByRole("button", { name: "再送する" }));

    expect(resend).toHaveBeenCalledWith({
      invitationId: "inv_1",
      reason: "届かない",
      redirectUrl: `${window.location.origin}/invitations/accept`,
      sessionToken: "test-session-token",
    });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("再送できませんでした");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "再送する" }));
    expect(await screen.findByText(/へ招待メールを再送しました/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("状態の絞り込みとメール検索を、ページを先頭に戻して一覧の取得へ渡す", async () => {
    const user = userEvent.setup();
    render(<SystemAdminInvitationsPage />);
    await screen.findByText("invitee@example.test");

    await user.click(screen.getByRole("combobox", { name: "状態" }));
    await user.click(await screen.findByRole("option", { name: "取消済み" }));
    expect(list).toHaveBeenLastCalledWith({ status: "revoked", limit: 20, offset: 0 });

    await user.type(screen.getByLabelText("メールアドレスで検索"), " invitee ");
    await user.click(screen.getByRole("button", { name: "検索" }));
    expect(list).toHaveBeenLastCalledWith({
      status: "revoked",
      query: "invitee",
      limit: 20,
      offset: 0,
    });
  });

  it("ページ送りでoffsetを進める", async () => {
    const user = userEvent.setup();
    list.mockResolvedValue({ items: [pendingAdmin], totalCount: 25 });
    render(<SystemAdminInvitationsPage />);
    await screen.findByText("invitee@example.test");

    expect(screen.getByRole("button", { name: "前へ" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "次へ" }));
    expect(list).toHaveBeenLastCalledWith({ limit: 20, offset: 20 });
  });

  it("一覧の取得に失敗したらエラーと再試行を出す", async () => {
    const user = userEvent.setup();
    list.mockRejectedValueOnce(createConvexClientError("システム管理者権限が必要です"));
    render(<SystemAdminInvitationsPage />);
    expect(await screen.findByText("システム管理者権限が必要です")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "再試行" }));
    expect(await screen.findByText("invitee@example.test")).toBeInTheDocument();
  });

  it("0件のときは空の案内を出す", async () => {
    list.mockResolvedValue({ items: [], totalCount: 0 });
    render(<SystemAdminInvitationsPage />);
    expect(await screen.findByText("条件に合う招待はありません。")).toBeInTheDocument();
  });
});
