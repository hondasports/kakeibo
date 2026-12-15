import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { GroupDeletionStatusPage } from "./GroupDeletionStatusPage";

const { navigateMock, resumeMock, useMutationMock, useQueryMock } = vi.hoisted(() => ({
  navigateMock: vi.fn(),
  resumeMock: vi.fn(),
  useMutationMock: vi.fn(),
  useQueryMock: vi.fn(),
}));

vi.mock("../../../../convex/_generated/api", () => ({
  api: {
    groups: {
      deletion: {
        getGroupDeletionStatus: "groups.deletion.getGroupDeletionStatus",
        resumeGroupDeletion: "groups.deletion.resumeGroupDeletion",
      },
      queries: { listMyGroups: "groups.queries.listMyGroups" },
    },
  },
}));

vi.mock("convex/react", () => ({
  useMutation: useMutationMock,
  useQuery: useQueryMock,
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => navigateMock };
});

function renderPage() {
  return renderWithProviders(
    <MemoryRouter initialEntries={["/group/delete/status/job-001"]}>
      <Routes>
        <Route path="/group/delete/status/:jobId" element={<GroupDeletionStatusPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function mockStatus(status: string, groups: unknown[] = []) {
  useQueryMock.mockImplementation((reference: string) => {
    if (reference.includes("getGroupDeletionStatus")) {
      return { jobId: "job-001", groupName: "佐藤家", status, updatedAt: 1 };
    }
    if (reference.includes("listMyGroups")) return groups;
    return undefined;
  });
}

describe("GroupDeletionStatusPage", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    resumeMock.mockReset();
    resumeMock.mockResolvedValue(null);
    useMutationMock.mockReturnValue(resumeMock);
    useQueryMock.mockReset();
  });

  it.each([
    [
      "requested",
      "受付済み",
      "グループの削除を受け付けました",
      "削除処理を開始します。完了までしばらくお待ちください。",
      "この画面を閉じても処理は続きます。この処理は取り消し・復元できません。",
    ],
    [
      "running",
      "削除中",
      "グループを削除しています",
      "バックグラウンドで削除しています。完了までしばらくお待ちください。",
      "この画面を閉じても処理は続きます。この処理は取り消し・復元できません。",
    ],
    [
      "retry_wait",
      "自動再試行待ち",
      "グループの削除を自動で再試行します",
      "一時的な問題のため待機しています。操作は不要です。",
      "この画面を閉じても処理は続きます。この処理は取り消し・復元できません。",
    ],
    [
      "failed",
      "失敗",
      "グループの削除を完了できませんでした",
      "グループは利用できない状態のままです。削除を再開すると、残りの処理から進みます。",
      "この処理は取り消し・復元できません。再開しても、削除済みのデータは戻りません。",
    ],
    [
      "completed",
      "完了",
      "グループの削除が完了しました",
      "対象グループのデータは削除されました。",
      null,
    ],
  ])("%sを状態ラベル・見出し・説明文で区別する", (status, label, heading, description, note) => {
    mockStatus(status);
    const { container } = renderPage();

    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Suzumemo スズメモ" })).toHaveAttribute(
      "src",
      "/suzumemo-logo-lockup.svg",
    );
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    expect(screen.getByText(description)).toBeInTheDocument();
    if (note) expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByText("対象グループ")).toBeInTheDocument();
    expect(screen.getByText("佐藤家")).toBeInTheDocument();
    expect(screen.queryByText(/%|残り時間|完了見込み|batch_processing/)).not.toBeInTheDocument();
    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    expect(container.querySelector(".MuiTouchRipple-root")).toBeNull();
  });

  it("読込中はSuzumemoLoadingStateで待機状態を示す", () => {
    useQueryMock.mockReturnValue(undefined);
    renderPage();

    expect(
      screen.getByRole("status", { name: "グループ削除状況を読み込み中" }),
    ).toBeInTheDocument();
    expect(screen.getByText("グループ削除の状況を確認しています。")).toBeInTheDocument();
  });

  it("failedはoriginal requester向け再開操作を1つ表示する", async () => {
    mockStatus("failed");
    const { container } = renderPage();

    const retryButton = screen.getByRole("button", { name: "削除を再開する" });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await userEvent.setup().click(retryButton);
    expect(resumeMock).toHaveBeenCalledWith({ jobId: "job-001" });
    expect(container.querySelector(".MuiTouchRipple-root")).toBeNull();
  });

  it("completed後に残グループがあれば選択画面へ進む", async () => {
    mockStatus("completed", [{ _id: "group-002" }]);
    renderPage();

    const nextButton = screen.getByRole("button", { name: "グループ選択へ進む" });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await userEvent.setup().click(nextButton);
    expect(navigateMock).toHaveBeenCalledWith("/group/select");
  });

  it("completed後に残グループがなければ作成画面へ進む", async () => {
    mockStatus("completed", []);
    renderPage();

    const nextButton = screen.getByRole("button", { name: "新しいグループを作成する" });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await userEvent.setup().click(nextButton);
    expect(navigateMock).toHaveBeenCalledWith("/group/setup");
  });

  it("jobなしと権限なしを区別せず、通常導線へのボタンを1つ置く", async () => {
    useQueryMock.mockReturnValue(null);
    renderPage();

    expect(
      screen.getByRole("heading", { name: "グループ削除の要求が見つかりません" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "削除を再開する" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await userEvent.setup().click(screen.getByRole("button", { name: "新しいグループを作成する" }));
    expect(navigateMock).toHaveBeenCalledWith("/group/setup");
  });

  it("通信errorを再読み込み可能な状態として枠なしで表示する", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      useQueryMock.mockImplementation(() => {
        throw new Error("network error");
      });
      const { container } = renderPage();
      expect(
        screen.getByRole("heading", { name: "グループ削除状況を読み込めませんでした" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "再読み込み" })).toBeInTheDocument();
      expect(container.querySelector(".MuiPaper-root")).toBeNull();
    } finally {
      consoleError.mockRestore();
    }
  });
});
