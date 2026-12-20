import { CssBaseline, ThemeProvider } from "@mui/material";
import { screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import "./GroupSettingsPanelTestMocks";
import { renderWithProviders } from "../../../test/render";
import { theme } from "../../../theme";
import { GroupSettingsPanel } from "./GroupSettingsPanel";
import { inviteMemberMock, useQueryMock, useUserMock } from "./GroupSettingsPanelTestMocks";

type GroupSettingsQueryFixture = {
  groupId?: string;
  groupName?: string;
  groups?: Array<{ _id: string; name: string; role: "owner" | "member"; isActive: boolean }>;
  memberCount?: 1 | 2;
  pendingInvitationCount?: 0 | 1;
};

function mockOwnerGroupQueries({
  groupId = "group-001",
  groupName = "佐藤家",
  groups = [{ _id: groupId, name: groupName, role: "owner", isActive: true }],
  memberCount = 1,
  pendingInvitationCount = 0,
}: GroupSettingsQueryFixture = {}) {
  const members = [
    {
      userId: "https://issuer.example|owner-clerk-id",
      role: "owner",
      displayName: "オーナー",
      email: "owner@example.com",
      createdAt: 1000,
    },
    ...(memberCount === 2
      ? [
          {
            userId: "user-member",
            role: "member",
            displayName: "メンバー",
            email: "member@example.com",
            createdAt: 1000,
          },
        ]
      : []),
  ];
  const pendingInvitations =
    pendingInvitationCount === 1
      ? [
          {
            _id: "invite-001",
            email: "pending@example.com",
            status: "pending",
            createdAt: Date.UTC(2026, 0, 15, 3, 30),
          },
        ]
      : [];

  useQueryMock.mockImplementation((reference: string, args?: unknown) => {
    if (args === "skip") return undefined;
    if (typeof reference === "string" && reference.includes("groups.queries.getMyGroup")) {
      return {
        _id: groupId,
        name: groupName,
        role: "owner",
        createdAt: 1000,
      };
    }
    if (typeof reference === "string" && reference.includes("groups.queries.listMyGroups")) {
      return groups;
    }
    if (typeof reference === "string" && reference.includes("groups.queries.getGroupMembers")) {
      return members;
    }
    if (
      typeof reference === "string" &&
      reference.includes("groups.queries.listPendingGroupInvitations")
    ) {
      return pendingInvitations;
    }
    if (
      typeof reference === "string" &&
      reference.includes("groups.auditLogs.listManagementAuditLogs")
    ) {
      return [
        {
          _id: `log-${groupId}`,
          action: "group_name_changed",
          actionLabel: "グループ名を変更",
          actorDisplayName: "オーナー",
          targetLabel: groupName,
          beforeValue: groupName,
          afterValue: `${groupName}（更新後）`,
          createdAt: Date.UTC(2026, 0, 10, 12, 0),
        },
      ];
    }
    return [];
  });
}

describe("GroupSettingsPanel（表示）", () => {
  it("複数グループがあると切替 UI を表示する", () => {
    renderWithProviders(<GroupSettingsPanel />);

    expect(screen.getByRole("heading", { name: "グループ", level: 2 })).toBeInTheDocument();
    expect(screen.getByLabelText("現在のグループ")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "切り替え" })).toBeInTheDocument();
  });
  it("設定台帳では概要を先に表示し、管理UIを展開できる", async () => {
    const user = userEvent.setup();
    renderWithProviders(<GroupSettingsPanel defaultExpanded={false} />);

    const trigger = screen.getByRole("button", { name: "管理する" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveAttribute("aria-controls", "group-management-content");
    expect(screen.getByText(/2人・オーナー・保留中の招待 1件/)).toBeInTheDocument();
    expect(screen.queryByTestId("group-info-section")).not.toBeInTheDocument();

    await user.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("group-info-section")).toBeInTheDocument();
    expect(screen.queryByTestId("danger-zone-section")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /をグループから外す/ })).not.toBeInTheDocument();
  });
  it("メールアドレスを入力して招待を送れる", async () => {
    const user = userEvent.setup();
    renderWithProviders(<GroupSettingsPanel />);

    await user.type(
      screen.getByRole("textbox", { name: "招待するメールアドレス" }),
      "member@example.com",
    );
    await user.click(screen.getByRole("button", { name: "招待を送る" }));

    await waitFor(() => {
      expect(inviteMemberMock).toHaveBeenCalledWith({
        email: "member@example.com",
        redirectUrl: expect.stringContaining("/group/invitations/accept"),
      });
    });
  });
  it("現在のグループとメンバー一覧を表示する", () => {
    renderWithProviders(<GroupSettingsPanel />);

    expect(screen.getByLabelText("現在のグループ")).toBeInTheDocument();
    expect(screen.getByText("ログイン 太郎")).toBeInTheDocument();
    expect(screen.getByText("owner@example.com")).toBeInTheDocument();
    expect(screen.getByText("あなた")).toBeInTheDocument();
    expect(screen.getAllByText("オーナー").length).toBeGreaterThan(0);
    expect(screen.getAllByText("メンバー").length).toBeGreaterThan(0);
    expect(screen.getByText("member@example.com")).toBeInTheDocument();
  });
  it("ログイン中ユーザーの fullName がない場合は username を表示する", () => {
    useUserMock.mockReturnValue({
      user: {
        fullName: null,
        username: "friendly-owner",
        firstName: "名",
        lastName: "姓",
        primaryEmailAddress: { emailAddress: "owner@example.com" },
      },
    });

    renderWithProviders(<GroupSettingsPanel />);

    expect(screen.getByText("friendly-owner")).toBeInTheDocument();
    expect(screen.queryByText("名 姓")).not.toBeInTheDocument();
  });
  it("ログイン中ユーザーの username がない場合は firstName と lastName を結合して表示する", () => {
    useUserMock.mockReturnValue({
      user: {
        fullName: null,
        username: null,
        firstName: "名",
        lastName: "姓",
        primaryEmailAddress: { emailAddress: "owner@example.com" },
      },
    });

    renderWithProviders(<GroupSettingsPanel />);

    expect(screen.getByText("名 姓")).toBeInTheDocument();
  });
  it("表示名が未設定ならメールアドレスを主表示に使う", () => {
    useQueryMock.mockImplementation((reference: string) => {
      if (typeof reference === "string" && reference.includes("groups.queries.getMyGroup")) {
        return {
          _id: "group-001",
          name: "佐藤家",
          role: "owner",
          createdAt: 1000,
        };
      }
      if (typeof reference === "string" && reference.includes("groups.queries.listMyGroups")) {
        return [{ _id: "group-001", name: "佐藤家", role: "owner", isActive: true }];
      }
      if (typeof reference === "string" && reference.includes("groups.queries.getGroupMembers")) {
        return [
          {
            userId: "user-member",
            role: "member",
            displayName: "ユーザー",
            email: "member@example.com",
            createdAt: 1000,
          },
        ];
      }
      return [];
    });

    renderWithProviders(<GroupSettingsPanel />);

    expect(screen.getByText("member@example.com")).toBeInTheDocument();
    expect(screen.getByText("メール登録済み")).toBeInTheDocument();
  });
  it("オーナー向けにグループ管理の各セクションを順序どおり表示する", () => {
    renderWithProviders(<GroupSettingsPanel />);

    const sectionTitles = ["グループ情報", "メンバー管理", "招待管理", "管理操作ログ"];
    const headings = screen.getAllByRole("heading", { level: 3 });
    expect(headings.map((heading) => heading.textContent)).toEqual(sectionTitles);

    expect(screen.getByTestId("group-info-section")).toBeInTheDocument();
    expect(screen.getByTestId("member-management-section")).toBeInTheDocument();
    expect(screen.getByTestId("invite-management-section")).toBeInTheDocument();
    expect(screen.getByTestId("management-audit-log-section")).toBeInTheDocument();
    expect(screen.queryByTestId("danger-zone-section")).not.toBeInTheDocument();
    expect(screen.getByLabelText("グループ名")).toHaveValue("佐藤家");
    expect(screen.getByTestId("group-pending-invitation-list")).toBeInTheDocument();
    expect(screen.getByText("pending@example.com")).toBeInTheDocument();
    expect(screen.getByText("招待中")).toBeInTheDocument();
    expect(screen.getByText("グループ名を変更")).toBeInTheDocument();
    expect(screen.getByText("佐藤家 → 鈴木家")).toBeInTheDocument();
  });
  it("pending 招待がない場合は空状態を表示する", () => {
    useQueryMock.mockImplementation((reference: string) => {
      if (typeof reference === "string" && reference.includes("groups.queries.getMyGroup")) {
        return {
          _id: "group-001",
          name: "佐藤家",
          role: "owner",
          createdAt: 1000,
        };
      }
      if (typeof reference === "string" && reference.includes("groups.queries.listMyGroups")) {
        return [{ _id: "group-001", name: "佐藤家", role: "owner", isActive: true }];
      }
      if (typeof reference === "string" && reference.includes("groups.queries.getGroupMembers")) {
        return [
          {
            userId: "https://issuer.example|owner-clerk-id",
            role: "owner",
            displayName: "オーナー",
            email: "owner@example.com",
            createdAt: 1000,
          },
        ];
      }
      if (
        typeof reference === "string" &&
        reference.includes("groups.queries.listPendingGroupInvitations")
      ) {
        return [];
      }
      return [];
    });

    renderWithProviders(<GroupSettingsPanel />);

    expect(screen.getByTestId("group-pending-invitation-list-empty")).toHaveTextContent(
      "送信済みの招待はありません。",
    );
  });
  it("複数グループのオーナーも切替とグループ名変更へ到達できる", () => {
    renderWithProviders(<GroupSettingsPanel />);

    expect(screen.getByLabelText("現在のグループ")).toBeInTheDocument();
    expect(screen.getByLabelText("グループ名")).toHaveValue("佐藤家");
  });
  it("セクション見出しは aria-labelledby で関連付けられる", () => {
    renderWithProviders(<GroupSettingsPanel />);

    const groupInfoSection = screen.getByTestId("group-info-section");
    expect(groupInfoSection).toHaveAttribute("aria-labelledby", "group-info-section-heading");
    expect(screen.getByRole("heading", { level: 3, name: "グループ情報" })).toHaveAttribute(
      "id",
      "group-info-section-heading",
    );
  });
  it("1人グループ（招待0件）では役割・人数Chipを非表示にし、招待を残して管理操作ログを初期状態で畳む", async () => {
    const user = userEvent.setup();
    mockOwnerGroupQueries({ memberCount: 1, pendingInvitationCount: 0 });

    renderWithProviders(<GroupSettingsPanel />);

    const groupInfoSection = screen.getByTestId("group-info-section");
    expect(within(groupInfoSection).queryByText("オーナー")).not.toBeInTheDocument();
    expect(within(groupInfoSection).queryByText("1人")).not.toBeInTheDocument();
    expect(within(groupInfoSection).getByLabelText("グループ名")).toHaveValue("佐藤家");

    const inviteSection = screen.getByTestId("invite-management-section");
    expect(inviteSection).toBeInTheDocument();
    expect(
      within(inviteSection).getByRole("textbox", { name: "招待するメールアドレス" }),
    ).toBeVisible();
    expect(within(inviteSection).getByRole("button", { name: "招待を送る" })).toBeVisible();

    const auditLogSection = screen.getByTestId("management-audit-log-section");
    expect(auditLogSection).toHaveAttribute(
      "aria-labelledby",
      "management-audit-log-section-heading",
    );
    const heading = within(auditLogSection).getByRole("heading", {
      level: 3,
      name: "管理操作ログ",
    });
    expect(heading).toHaveAttribute("id", "management-audit-log-section-heading");

    const toggleButton = within(heading).getByRole("button", { name: "管理操作ログ" });
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
    expect(toggleButton).toHaveAttribute("aria-controls", "management-audit-log-content");
    expect(screen.queryByTestId("group-management-audit-log-list")).not.toBeInTheDocument();
    expect(screen.queryByText("グループ名を変更")).not.toBeInTheDocument();

    await user.click(toggleButton);

    expect(toggleButton).toHaveAttribute("aria-expanded", "true");
    expect(
      within(auditLogSection).getByText(
        "グループ名変更、メンバー解除、招待取り消しなどの管理操作履歴を確認できます。",
      ),
    ).toBeVisible();
    expect(within(auditLogSection).getByTestId("group-management-audit-log-list")).toBeVisible();
    expect(within(auditLogSection).getByText("グループ名を変更")).toBeVisible();
    expect(within(auditLogSection).getByText("佐藤家 → 佐藤家（更新後）")).toBeVisible();
  });
  it.each([
    {
      label: "メンバー1人・保留招待1件",
      memberCount: 1 as const,
      pendingInvitationCount: 1 as const,
      expectedCountLabel: "1人",
    },
    {
      label: "メンバー2人・保留招待0件",
      memberCount: 2 as const,
      pendingInvitationCount: 0 as const,
      expectedCountLabel: "2人",
    },
  ])(
    "$label の場合は役割・人数Chipと開いた管理操作ログをそのまま表示する",
    ({ memberCount, pendingInvitationCount, expectedCountLabel }) => {
      mockOwnerGroupQueries({ memberCount, pendingInvitationCount });

      renderWithProviders(<GroupSettingsPanel />);

      const groupInfoSection = screen.getByTestId("group-info-section");
      expect(within(groupInfoSection).getByText("オーナー")).toBeVisible();
      expect(within(groupInfoSection).getByText(expectedCountLabel)).toBeVisible();

      const auditLogSection = screen.getByTestId("management-audit-log-section");
      expect(
        within(auditLogSection).queryByRole("button", { name: "管理操作ログ" }),
      ).not.toBeInTheDocument();
      expect(
        within(auditLogSection).getByRole("heading", { level: 3, name: "管理操作ログ" }),
      ).toBeVisible();
      expect(within(auditLogSection).getByTestId("group-management-audit-log-list")).toBeVisible();
      expect(within(auditLogSection).getByText("グループ名を変更")).toBeVisible();
    },
  );
  it("1人グループで管理操作ログを開いた後に別の1人グループへ切り替わると閉じる", async () => {
    const user = userEvent.setup();
    const groups = [
      { _id: "group-001", name: "佐藤家", role: "owner" as const, isActive: true },
      { _id: "group-002", name: "高橋家", role: "owner" as const, isActive: false },
    ];
    mockOwnerGroupQueries({
      groupId: "group-001",
      groupName: "佐藤家",
      groups,
      memberCount: 1,
      pendingInvitationCount: 0,
    });

    const { rerender } = renderWithProviders(<GroupSettingsPanel />);

    await user.click(screen.getByRole("button", { name: "管理操作ログ" }));
    expect(screen.getByRole("button", { name: "管理操作ログ" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByText("佐藤家 → 佐藤家（更新後）")).toBeVisible();

    mockOwnerGroupQueries({
      groupId: "group-002",
      groupName: "高橋家",
      groups: [
        { _id: "group-001", name: "佐藤家", role: "owner", isActive: false },
        { _id: "group-002", name: "高橋家", role: "owner", isActive: true },
      ],
      memberCount: 1,
      pendingInvitationCount: 0,
    });

    rerender(
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <GroupSettingsPanel />
      </ThemeProvider>,
    );

    expect(screen.getByText("高橋家")).toBeVisible();
    expect(screen.getByRole("button", { name: "管理操作ログ" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByTestId("group-management-audit-log-list")).not.toBeInTheDocument();

    // 元の1人グループAへ戻しても、開閉状態を持ち越さず閉じている
    mockOwnerGroupQueries({
      groupId: "group-001",
      groupName: "佐藤家",
      groups,
      memberCount: 1,
      pendingInvitationCount: 0,
    });

    rerender(
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <GroupSettingsPanel />
      </ThemeProvider>,
    );

    expect(screen.getByText("佐藤家")).toBeVisible();
    expect(screen.getByRole("button", { name: "管理操作ログ" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByTestId("group-management-audit-log-list")).not.toBeInTheDocument();
  });
});
