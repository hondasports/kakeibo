import { MemoryRouter } from "react-router-dom";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { GroupSelectPage } from "./GroupSelectPage";

const { setActiveGroupMock, useNavigateMock, useGroupMembershipMock } = vi.hoisted(() => ({
  setActiveGroupMock: vi.fn(),
  useNavigateMock: vi.fn(),
  useGroupMembershipMock: vi.fn(),
}));

vi.mock("../hooks/useGroupMembership", () => ({
  useGroupMembership: useGroupMembershipMock,
}));

vi.mock("../../../../convex/_generated/api", () => ({
  api: {
    groups: {
      mutations: {
        setActiveGroup: "groups.mutations.setActiveGroup",
      },
    },
  },
}));

vi.mock("convex/react", () => ({
  useMutation: () => setActiveGroupMock,
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...actual,
    useNavigate: useNavigateMock,
  };
});

function renderPage() {
  return renderWithProviders(
    <MemoryRouter>
      <GroupSelectPage />
    </MemoryRouter>,
  );
}

function mockGroups(groups: Array<Record<string, unknown>>) {
  useGroupMembershipMock.mockReturnValue({
    group: null,
    groups,
    hasGroups: true,
    needsSelection: true,
    isLoading: false,
  });
}

function twoGroups() {
  return [
    { _id: "group-001", name: "佐藤家", role: "owner", isActive: true, createdAt: 1000 },
    { _id: "group-002", name: "鈴木家", role: "member", isActive: false, createdAt: 2000 },
  ];
}

describe("GroupSelectPage", () => {
  beforeEach(() => {
    setActiveGroupMock.mockReset();
    useNavigateMock.mockReset();
    useGroupMembershipMock.mockReset();
    setActiveGroupMock.mockResolvedValue("group-001");
    useNavigateMock.mockReturnValue(vi.fn());
    mockGroups([]);
  });

  it("複数グループを「一緒に記録する場所」として一覧表示する", () => {
    mockGroups(twoGroups());

    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "グループを選択" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "家計データはグループ単位で共有されます。一緒に記録する場所を選んでください。",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("佐藤家")).toBeInTheDocument();
    expect(screen.getByText("鈴木家")).toBeInTheDocument();
    expect(screen.getByText(/オーナー・作成/)).toBeInTheDocument();
    expect(screen.getByText(/メンバー・作成/)).toBeInTheDocument();
  });

  it("利用中のグループを文字で示し、選択ボタンを出さない", () => {
    mockGroups(twoGroups());

    renderPage();

    expect(screen.getByText("利用中")).toBeInTheDocument();
    const activeItem = screen.getByText("佐藤家").closest("li");
    expect(activeItem).not.toBeNull();
    expect(within(activeItem as HTMLElement).queryByRole("button")).toBeNull();
    expect(screen.getAllByRole("button", { name: "このグループを使う" })).toHaveLength(1);
  });

  it("グループ一覧をリスト構造で表示する", () => {
    mockGroups(twoGroups());

    renderPage();

    const list = screen.getByRole("list");
    expect(list).toHaveAttribute("role", "list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText("佐藤家")).toBeInTheDocument();
    expect(within(list).getByText("鈴木家")).toBeInTheDocument();
  });

  it("グループを切り替えると activeGroup を更新して home へ戻る", async () => {
    const user = userEvent.setup();
    const navigateMock = vi.fn();
    useNavigateMock.mockReturnValue(navigateMock);
    mockGroups(twoGroups());

    renderPage();

    await user.click(screen.getByRole("button", { name: "このグループを使う" }));

    await waitFor(() => {
      expect(setActiveGroupMock).toHaveBeenCalledWith({ groupId: "group-002" });
      expect(navigateMock).toHaveBeenCalledWith("/", { replace: true });
    });
  });

  it("切り替え中は他のグループの選択を受け付けない", async () => {
    const user = userEvent.setup();
    useNavigateMock.mockReturnValue(vi.fn());
    setActiveGroupMock.mockReturnValue(new Promise(() => {}));
    mockGroups([
      { _id: "group-001", name: "佐藤家", role: "owner", isActive: true, createdAt: 1000 },
      { _id: "group-002", name: "鈴木家", role: "member", isActive: false, createdAt: 2000 },
      { _id: "group-003", name: "田中家", role: "member", isActive: false, createdAt: 3000 },
    ]);

    renderPage();

    const suzukiItem = screen.getByText("鈴木家").closest("li") as HTMLElement;
    const tanakaItem = screen.getByText("田中家").closest("li") as HTMLElement;
    await user.click(within(suzukiItem).getByRole("button", { name: "このグループを使う" }));

    await waitFor(() => {
      expect(within(suzukiItem).getByRole("button", { name: "切り替え中..." })).toBeDisabled();
    });
    expect(within(tanakaItem).getByRole("button", { name: "このグループを使う" })).toBeDisabled();
  });

  it("切替に失敗するとエラーを表示し、再試行できる", async () => {
    const user = userEvent.setup();
    const navigateMock = vi.fn();
    useNavigateMock.mockReturnValue(navigateMock);
    mockGroups(twoGroups());
    setActiveGroupMock.mockRejectedValueOnce(new Error("network")).mockResolvedValue("group-002");

    renderPage();

    await user.click(screen.getByRole("button", { name: "このグループを使う" }));

    await waitFor(() => {
      expect(
        screen.getByText("グループを切り替えできませんでした。もう一度お試しください。"),
      ).toBeInTheDocument();
    });
    expect(navigateMock).not.toHaveBeenCalledWith("/", { replace: true });

    await user.click(screen.getByRole("button", { name: "このグループを使う" }));
    await waitFor(() => {
      expect(setActiveGroupMock).toHaveBeenCalledTimes(2);
    });
  });

  it("新しいグループを作成する導線を補足文とともに表示する", async () => {
    const user = userEvent.setup();
    const navigateMock = vi.fn();
    useNavigateMock.mockReturnValue(navigateMock);
    mockGroups(twoGroups());

    renderPage();

    expect(
      screen.getByText("新しいグループを作成すると、そのグループが利用中になります。"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "新しいグループを作成" }));

    expect(navigateMock).toHaveBeenCalledWith("/group/setup");
  });
});
