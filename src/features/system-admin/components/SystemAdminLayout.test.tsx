import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { designTokens } from "../../../designTokens";
import { collectEmotionDeclarations } from "../../../test/cssText";
import { setSignOutState } from "../../auth";

const { useClerkMock, useUserMock, useMediaQueryMock } = vi.hoisted(() => ({
  useClerkMock: vi.fn(),
  useUserMock: vi.fn(),
  useMediaQueryMock: vi.fn(),
}));

vi.mock("@clerk/react", () => ({
  useClerk: useClerkMock,
  useUser: useUserMock,
}));
vi.mock("@mui/material", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@mui/material")>()),
  useMediaQuery: useMediaQueryMock,
}));

import { SystemAdminLayout } from "./SystemAdminLayout";

function accountMenuButtonName(label: string) {
  return `${label}（ログイン中のアカウント）のメニューを開く`;
}

function renderSystemAdminLayout(initialEntries: string[] = ["/admin"]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <SystemAdminLayout environment="preview" />
    </MemoryRouter>,
  );
}

describe("SystemAdminLayout", () => {
  beforeEach(() => {
    setSignOutState({ pending: false, error: "" });
    useClerkMock.mockReset();
    useUserMock.mockReset();
    useMediaQueryMock.mockReset();
    useClerkMock.mockReturnValue({ signOut: vi.fn(), openUserProfile: vi.fn() });
    useUserMock.mockReturnValue({
      user: { firstName: "管理者", primaryEmailAddress: { emailAddress: "admin@example.test" } },
    });
    useMediaQueryMock.mockReturnValue(true);
  });

  it("管理者モードと環境と家計データ非表示を常設する", () => {
    renderSystemAdminLayout();

    expect(screen.getByText("システム管理者として操作")).toBeInTheDocument();
    expect(screen.getByText("環境: Preview")).toBeInTheDocument();
    expect(screen.getByText(/家計データは表示されません/)).toBeInTheDocument();
    expect(screen.getByRole("navigation")).toBeInTheDocument();
  });

  it("管理者メニューに「招待」を出し、招待の画面へ遷移できる", () => {
    renderSystemAdminLayout();

    expect(screen.getByRole("link", { name: "招待" })).toHaveAttribute(
      "href",
      "/admin/invitations",
    );
  });

  it("家計の枠と同じブランドを示し、現在位置をaria-currentで示す", () => {
    const { container } = renderSystemAdminLayout(["/admin/users"]);

    expect(container.querySelector('img[src="/suzumemo-app-icon.svg"]')).not.toBeNull();
    expect(screen.getByText("Suzumemo")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ユーザー" })).toHaveAttribute("aria-current", "page");
  });

  it("ブランドリンクは44pxの最小高さを持つ", () => {
    renderSystemAdminLayout();

    const brandLink = screen.getByRole("link", { name: /Suzumemo/ });
    expect(collectEmotionDeclarations(brandLink)).toMatch(
      new RegExp(`min-height:\\s*${designTokens.size.buttonMinHeightSp}`),
    );
  });

  it("ログイン中アカウントの表示名をヘッダーへ出し、メニューでメールアドレスを確認できる", async () => {
    const user = userEvent.setup();
    renderSystemAdminLayout();

    const accountButton = screen.getByRole("button", {
      name: accountMenuButtonName("管理者"),
    });
    expect(accountButton).toHaveTextContent("管理者");

    await user.click(accountButton);

    const emailItem = screen.getByText("admin@example.test").closest("[role='menuitem']");
    expect(emailItem).toHaveAttribute("aria-disabled", "true");
  });

  it("表示名を取得できないときはヘッダーへ「ログイン中」を出す", () => {
    useUserMock.mockReturnValue({ user: null });
    renderSystemAdminLayout();

    expect(
      screen.getByRole("button", { name: accountMenuButtonName("ログイン中") }),
    ).toHaveTextContent("ログイン中");
  });

  it("アカウントボタンのアクセシブルな名前に表示名を含める", () => {
    renderSystemAdminLayout();

    expect(
      screen.getByRole("button", {
        name: accountMenuButtonName("管理者"),
      }),
    ).toBeInTheDocument();
  });

  it("キーボードでメール項目とログアウトへフォーカスできる", async () => {
    const user = userEvent.setup();
    renderSystemAdminLayout();

    screen
      .getByRole("button", {
        name: accountMenuButtonName("管理者"),
      })
      .focus();
    await user.keyboard("{Enter}");

    const emailItem = screen.getByText("admin@example.test").closest("[role='menuitem']");
    const signOutItem = screen.getByRole("menuitem", { name: "ログアウト" });
    await waitFor(() => expect(emailItem).toHaveFocus());
    await user.keyboard("{ArrowDown}");
    expect(signOutItem).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(emailItem).toHaveFocus();
  });

  it("ログアウトはトップページへのredirectで実行する", async () => {
    const user = userEvent.setup();
    const signOut = vi.fn().mockResolvedValue(undefined);
    useClerkMock.mockReturnValue({ signOut, openUserProfile: vi.fn() });
    renderSystemAdminLayout();

    await user.click(screen.getByRole("button", { name: accountMenuButtonName("管理者") }));
    await user.click(screen.getByRole("menuitem", { name: "ログアウト" }));

    expect(signOut).toHaveBeenCalledWith({ redirectUrl: "/" });
  });

  it("ログアウト中はアカウントメニューを開けない", async () => {
    const user = userEvent.setup();
    const signOut = vi.fn().mockImplementation(() => new Promise(() => {}));
    useClerkMock.mockReturnValue({ signOut, openUserProfile: vi.fn() });
    renderSystemAdminLayout();

    await user.click(screen.getByRole("button", { name: accountMenuButtonName("管理者") }));
    await user.click(screen.getByRole("menuitem", { name: "ログアウト" }));

    expect(signOut).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("button", { name: accountMenuButtonName("ログアウト中") }),
    ).toBeDisabled();
  });

  it("ログアウト失敗時はアプリ本体と同じエラー文言を表示する", async () => {
    const user = userEvent.setup();
    const signOut = vi.fn().mockRejectedValue(new Error("offline"));
    useClerkMock.mockReturnValue({ signOut, openUserProfile: vi.fn() });
    renderSystemAdminLayout();

    await user.click(screen.getByRole("button", { name: accountMenuButtonName("管理者") }));
    await user.click(screen.getByRole("menuitem", { name: "ログアウト" }));

    expect(
      await screen.findByText(
        "ログアウトできませんでした。通信状態を確認して、もう一度お試しください。",
      ),
    ).toBeInTheDocument();
  });

  it("スマートフォン幅でもメニュー・見出し・環境Chip・アカウント表示を残す", () => {
    useMediaQueryMock.mockReturnValue(false);
    renderSystemAdminLayout();

    expect(screen.getByRole("button", { name: "管理メニューを開く" })).toBeInTheDocument();
    expect(screen.getByText("システム管理者として操作")).toBeInTheDocument();
    expect(screen.getByText("環境: Preview")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: accountMenuButtonName("管理者") })).toHaveTextContent(
      "管理者",
    );
  });
});
