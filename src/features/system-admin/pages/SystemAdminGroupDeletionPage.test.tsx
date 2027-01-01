import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useMutationMock, useQueryMock } = vi.hoisted(() => ({
  useMutationMock: vi.fn(),
  useQueryMock: vi.fn(),
}));
vi.mock("convex/react", () => ({
  useAction: useMutationMock,
  useMutation: useMutationMock,
  useQuery: useQueryMock,
}));
vi.mock("@clerk/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@clerk/react")>()),
  useAuth: () => ({ getToken: async () => "test-session-token" }),
  useReverification: (fetcher: unknown) => fetcher,
}));

import { SystemAdminGroupDeletionPage } from "./SystemAdminGroupDeletionPage";

describe("SystemAdminGroupDeletionPage", () => {
  const resumeMock = vi.fn();

  beforeEach(() => {
    resumeMock.mockReset().mockResolvedValue(null);
    useMutationMock.mockReturnValue(resumeMock);
    useQueryMock.mockReturnValue({
      environment: "preview",
      isDone: true,
      continueCursor: "",
      page: [
        {
          jobId: "job-1",
          targetGroupIdSnapshot: "group-1",
          targetGroupNameSnapshot: "対象家計",
          source: "owner",
          status: "failed",
          stage: "categories",
          isActive: false,
          attemptCount: 6,
          maxAttempts: 6,
          lastErrorCategory: "batch_processing_failed",
          deletedCounts: {},
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    });
  });

  it("削除ジョブを台帳行のlistで示し、行の見出しをグループ名にする", () => {
    render(<SystemAdminGroupDeletionPage />);

    const jobList = screen.getByRole("list", { name: "削除ジョブ一覧" });
    expect(within(jobList).getAllByRole("listitem")).toHaveLength(1);
    expect(
      within(jobList).getByRole("heading", { level: 4, name: "対象家計" }),
    ).toBeInTheDocument();
  });

  it("failed jobだけを再開確認し、理由を送信する", async () => {
    const user = userEvent.setup();
    render(<SystemAdminGroupDeletionPage />);
    await user.click(screen.getByRole("button", { name: "削除ジョブを再開" }));
    expect(screen.getByText("削除処理を再開")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "再開理由" }), "原因を確認したため");
    await user.click(screen.getByRole("button", { name: "再開する" }));
    expect(resumeMock).toHaveBeenCalledWith({
      jobId: "job-1",
      reason: "原因を確認したため",
      sessionToken: "test-session-token",
    });
  });

  it("キャンセルして開き直すと、前に入力した理由は残らない", async () => {
    const user = userEvent.setup();
    render(<SystemAdminGroupDeletionPage />);
    await user.click(screen.getByRole("button", { name: "削除ジョブを再開" }));
    await user.type(screen.getByRole("textbox", { name: "再開理由" }), "原因を確認したため");
    await user.click(screen.getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByText("削除処理を再開")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "削除ジョブを再開" }));

    expect(screen.getByRole("textbox", { name: "再開理由" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "再開する" })).toBeDisabled();
    expect(resumeMock).not.toHaveBeenCalled();
  });

  it("再開に失敗しても理由を残して開いたままにする", async () => {
    const user = userEvent.setup();
    resumeMock.mockRejectedValueOnce(new Error("resume failed"));
    render(<SystemAdminGroupDeletionPage />);
    await user.click(screen.getByRole("button", { name: "削除ジョブを再開" }));
    await user.type(screen.getByRole("textbox", { name: "再開理由" }), "原因を確認したため");
    await user.click(screen.getByRole("button", { name: "再開する" }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "再開理由" })).toHaveValue("原因を確認したため");
    expect(screen.getByRole("button", { name: "再開する" })).toBeEnabled();
  });

  it("requestedステータスで絞り込める", async () => {
    const user = userEvent.setup();
    render(<SystemAdminGroupDeletionPage />);
    await user.click(screen.getByRole("combobox", { name: "状態" }));
    await user.click(screen.getByRole("option", { name: "受付済み" }));
    expect(useQueryMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: "requested" }),
    );
  });
});
