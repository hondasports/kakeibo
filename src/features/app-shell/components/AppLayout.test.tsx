import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName } from "convex/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { getCurrentWeekStartDate } from "../../week";
import { AppLayout } from "./AppLayout";

const { useClerkMock, useUserMock, useMediaQueryMock, useLocationMock } = vi.hoisted(() => ({
  useClerkMock: vi.fn(),
  useUserMock: vi.fn(),
  useMediaQueryMock: vi.fn(),
  useLocationMock: vi.fn(),
}));
const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock("@clerk/react", () => ({
  useClerk: useClerkMock,
  useUser: useUserMock,
}));

vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
}));

vi.mock("react-router-dom", () => ({
  Link: ({
    children,
    to,
    ...props
  }: { children: React.ReactNode; to: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props} href={to}>
      {children}
    </a>
  ),
  Outlet: () => <div>Outlet</div>,
  useLocation: () => useLocationMock(),
  useNavigation: () => ({ location: undefined, state: "idle" }),
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));

vi.mock("@mui/material", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@mui/material")>();
  return {
    ...actual,
    useMediaQuery: useMediaQueryMock,
  };
});

const singleGroup = [
  {
    _id: "group-active",
    clerkOrganizationId: "org-active",
    createdAt: 1,
    isActive: true,
    name: "山田家",
    role: "owner",
  },
];
const multipleGroups = [
  ...singleGroup,
  {
    _id: "group-inactive",
    clerkOrganizationId: "org-inactive",
    createdAt: 2,
    isActive: false,
    name: "佐藤家",
    role: "member",
  },
];

function mockShellQueries({
  groups = singleGroup,
  weeklyStartDay = 1,
}: { groups?: unknown; weeklyStartDay?: number } = {}) {
  useQueryMock.mockImplementation((reference: unknown) => {
    if (
      getFunctionName(reference as Parameters<typeof getFunctionName>[0]) ===
      "groups/queries:listMyGroups"
    ) {
      return groups;
    }
    return { weeklyStartDay };
  });
}

describe("AppLayout サイドバー開閉", () => {
  beforeEach(() => {
    useClerkMock.mockReturnValue({
      openUserProfile: vi.fn(),
      signOut: vi.fn(),
    });
    useUserMock.mockReturnValue({ user: null });
    mockShellQueries();
    useLocationMock.mockReturnValue({ pathname: "/" });
  });

  describe("PC表示（isPC=true）", () => {
    beforeEach(() => {
      useMediaQueryMock.mockReturnValue(true);
    });

    it("初期状態でサイドバーが開いており、ChevronLeftアイコン付きの閉じるボタンが表示される", () => {
      renderWithProviders(<AppLayout />);

      // サイドメニューが表示されている
      expect(screen.getByLabelText("サイドメニュー")).toBeInTheDocument();
      // ChevronLeft（閉じる）アイコン付きのトグルボタンが存在する
      expect(screen.getByRole("button", { name: "サイドバーを閉じる" })).toBeInTheDocument();
    });

    it("閉じるボタンをクリックするとナビラベルが非表示になりChevronRightアイコンに切り替わる", async () => {
      const user = userEvent.setup();
      renderWithProviders(<AppLayout />);

      await user.click(screen.getByRole("button", { name: "サイドバーを閉じる" }));

      // サイドメニューのナビラベルがDOMから取り除かれる（ヘッダーの画面名は残る）
      const drawer = screen.getByLabelText("サイドメニュー");
      expect(within(drawer).queryByText("ホーム")).not.toBeInTheDocument();
      // ドロワーを畳むとヘッダーにブランドと画面名が出る
      expect(screen.getByText("ホーム")).toBeInTheDocument();
      // アイコンがChevronRight（開く）に切り替わる
      expect(screen.getByRole("button", { name: "サイドバーを開く" })).toBeInTheDocument();
    });

    it("閉じた後に開くボタンをクリックするとサイドバーが復元される", async () => {
      const user = userEvent.setup();
      renderWithProviders(<AppLayout />);

      await user.click(screen.getByRole("button", { name: "サイドバーを閉じる" }));
      await user.click(screen.getByRole("button", { name: "サイドバーを開く" }));

      // ナビラベルがDOMに再表示される
      expect(screen.getByText("ホーム")).toBeInTheDocument();
      // 閉じるボタンに戻る
      expect(screen.getByRole("button", { name: "サイドバーを閉じる" })).toBeInTheDocument();
    });

    it("履歴リンクにユーザーの週開始曜日を反映する", () => {
      mockShellQueries({ weeklyStartDay: 3 });

      renderWithProviders(<AppLayout />);

      expect(screen.getByRole("link", { name: "履歴" })).toHaveAttribute(
        "href",
        `/weeks/${getCurrentWeekStartDate(3)}`,
      );
    });

    it("/export ではドロワーの設定を選択中にする", () => {
      useLocationMock.mockReturnValue({ pathname: "/export" });

      renderWithProviders(<AppLayout />);

      const drawer = screen.getByLabelText("サイドメニュー");
      expect(within(drawer).getByRole("link", { name: "設定" })).toHaveAttribute(
        "aria-current",
        "page",
      );
    });

    it("複数グループならヘッダーにactiveな家計簿名の切替リンクを表示し、既存の操作を残す", () => {
      mockShellQueries({ groups: multipleGroups });
      const { container } = renderWithProviders(<AppLayout />);
      const header = container.querySelector("header");

      expect(header).not.toBeNull();
      const link = within(header as HTMLElement).getByRole("link", {
        name: "家計簿：山田家を切り替える",
      });
      expect(link).toHaveAttribute("href", "/group/select");
      expect(within(header as HTMLElement).queryByText(/佐藤家/)).not.toBeInTheDocument();
      expect(screen.getByLabelText("履歴を検索")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "ユーザーメニューを開く" })).toBeInTheDocument();
    });

    it("1グループだけならヘッダーに家計簿名の切替リンクを表示しない", () => {
      renderWithProviders(<AppLayout />);

      expect(screen.queryByRole("link", { name: /家計簿：/ })).not.toBeInTheDocument();
    });
  });

  describe("スマートフォン表示（isPC=false）", () => {
    beforeEach(() => {
      useMediaQueryMock.mockReturnValue(false);
    });

    it("ボトムナビゲーションが表示され、サイドバー開閉ボタンは存在しない", () => {
      renderWithProviders(<AppLayout />);

      expect(screen.getByLabelText("ボトムナビゲーション")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "サイドバーを閉じる" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "サイドバーを開く" })).not.toBeInTheDocument();
    });

    it("ボトムナビゲーションの各項目にラベルとアイコンが表示される", () => {
      renderWithProviders(<AppLayout />);

      const bottomNavigation = screen.getByLabelText("ボトムナビゲーション");
      for (const label of ["ホーム", "入力", "履歴", "使い方", "設定"]) {
        const link = screen.getByRole("link", { name: label });
        expect(bottomNavigation).toContainElement(link);
        expect(link.querySelector("svg")).toBeInTheDocument();
      }
    });

    it("ヘッダーに履歴検索窓を表示する", () => {
      renderWithProviders(<AppLayout />);

      expect(screen.getByLabelText("履歴を検索")).toBeInTheDocument();
    });

    it("ヘッダーにブランドと現在の画面名を表示する", () => {
      const { container } = renderWithProviders(<AppLayout />);
      const header = container.querySelector("header");

      expect(header).not.toBeNull();
      expect(header!.querySelector('img[src="/suzumemo-app-icon.svg"]')).toBeInTheDocument();
      expect(within(header as HTMLElement).getByText("ホーム")).toBeInTheDocument();
    });

    it("ヘッダーの画面名はSPでも折り返さない", () => {
      const { container } = renderWithProviders(<AppLayout />);
      const header = container.querySelector("header");
      const title = within(header as HTMLElement).getByText("ホーム");

      // 日本語は1文字ずつ折り返せるため、折り返し禁止を明示する（縦並び防止）
      expect(title).toHaveStyle("white-space: nowrap");
    });

    it("/export ではヘッダーを設定にし、下部ナビの設定を選択中にする", () => {
      useLocationMock.mockReturnValue({ pathname: "/export" });

      const { container } = renderWithProviders(<AppLayout />);
      const header = container.querySelector("header");

      expect(header).not.toBeNull();
      expect(within(header as HTMLElement).getByText("設定")).toBeInTheDocument();
      expect(within(header as HTMLElement).queryByText("Suzumemo")).not.toBeInTheDocument();
      const bottomNavigation = screen.getByLabelText("ボトムナビゲーション");
      expect(within(bottomNavigation).getByRole("link", { name: "設定" })).toHaveAttribute(
        "aria-current",
        "page",
      );
    });

    it("複数グループでもSPのヘッダーには家計簿名の切替リンクを表示しない", () => {
      mockShellQueries({ groups: multipleGroups });

      renderWithProviders(<AppLayout />);

      expect(screen.queryByRole("link", { name: /家計簿：/ })).not.toBeInTheDocument();
    });

    it("狭いSPでは画面名側を縮めず、検索欄側が縮むflex契約にする", () => {
      const { container } = renderWithProviders(<AppLayout />);
      const header = container.querySelector("header");
      const title = within(header as HTMLElement).getByText("ホーム");
      const titleArea = title.parentElement;
      const searchForm = container.querySelector(".app-header-search");
      const actionArea = searchForm?.parentElement;
      const userMenuButton = screen.getByRole("button", { name: "ユーザーメニューを開く" });

      expect(title).toHaveStyle("flex-shrink: 0");
      expect(titleArea).toHaveStyle("flex-shrink: 0");
      expect(actionArea).toHaveStyle("min-width: 0");
      expect(userMenuButton).toHaveStyle("flex-shrink: 0");
    });
  });
});
