import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { AccountDeletionStatusPage } from "./AccountDeletionStatusPage";

const { useConvexAuthMock, useMutationMock, useNavigateMock, useQueryMock } = vi.hoisted(() => ({
  useConvexAuthMock: vi.fn(),
  useMutationMock: vi.fn(),
  useNavigateMock: vi.fn(),
  useQueryMock: vi.fn(),
}));

vi.mock("convex/react", () => ({
  useConvexAuth: useConvexAuthMock,
  useMutation: useMutationMock,
  useQuery: useQueryMock,
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: useNavigateMock };
});

vi.mock("../../../../convex/_generated/api", () => ({
  api: {
    accountDeletion: {
      getMyAccountDeletionStatus: "account-deletion-status",
      retryAccountDeletion: "retry-account-deletion",
    },
  },
}));

describe("AccountDeletionStatusPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useConvexAuthMock.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useMutationMock.mockReturnValue(vi.fn());
    useNavigateMock.mockReturnValue(vi.fn());
    useQueryMock.mockReturnValue(undefined);
  });

  it("認証済みなら削除ステータスを問い合わせる", () => {
    renderWithProviders(<AccountDeletionStatusPage />);

    expect(useQueryMock).toHaveBeenCalledWith("account-deletion-status", {});
  });

  it("認証確認中は状態ラベルと見出しで区別する", () => {
    useConvexAuthMock.mockReturnValue({ isAuthenticated: false, isLoading: true });
    renderWithProviders(<AccountDeletionStatusPage />);

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByText("認証確認中")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "ログイン状態を確認しています" }),
    ).toBeInTheDocument();
    expect(screen.getByText("退会状況を表示できるか確認しています。")).toBeInTheDocument();
  });

  it("状況の読込中は状態ラベルと見出しで区別する", () => {
    renderWithProviders(<AccountDeletionStatusPage />);

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByText("読込中")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "退会状況を読み込んでいます" })).toBeInTheDocument();
    expect(screen.getByText("最新の退会処理の状態を確認しています。")).toBeInTheDocument();
  });

  it("未認証が確定したらログインし直しの案内を枠付きPaperなしで表示する", () => {
    useConvexAuthMock.mockReturnValue({ isAuthenticated: false, isLoading: false });
    const { container } = renderWithProviders(<AccountDeletionStatusPage />);

    expect(useQueryMock).toHaveBeenCalledWith("account-deletion-status", "skip");
    expect(screen.getByText("未認証")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Suzumemo スズメモ" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "ログインが必要です" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ホームへ戻る" })).toBeInTheDocument();
    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    expect(container.querySelector(".MuiTouchRipple-root")).toBeNull();
  });

  it("退会要求がないときは要求なしのラベル・見出し・設定への導線を表示する", () => {
    useQueryMock.mockReturnValue(null);
    const { container } = renderWithProviders(<AccountDeletionStatusPage />);

    expect(screen.getByText("要求なし")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "アカウント削除の要求が見つかりません" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "設定に戻る" })).toBeInTheDocument();
    expect(container.querySelector(".MuiPaper-root")).toBeNull();
  });

  it("処理中はページを閉じても続くことと完了メールの案内を表示する", () => {
    useQueryMock.mockReturnValue({ status: "purging_groups", nextRetryAt: null });
    renderWithProviders(<AccountDeletionStatusPage />);

    expect(screen.getByText("処理中")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "グループデータを削除しています" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/ページを閉じても処理は続きます/)).toBeInTheDocument();
    expect(screen.getByText(/メールアドレスへお知らせします/)).toBeInTheDocument();
    expect(screen.queryByText(/進捗率|完了見込み|内部エラー/)).not.toBeInTheDocument();
    // 処理中は GroupRouteGuard が全画面をこのページへ戻すため、設定への導線は出さない
    expect(screen.queryByRole("button", { name: "設定に戻る" })).not.toBeInTheDocument();
  });

  it("identity_deleted では残り処理の案内を表示する", () => {
    useQueryMock.mockReturnValue({ status: "identity_deleted", nextRetryAt: null });
    renderWithProviders(<AccountDeletionStatusPage />);

    expect(screen.getByText("処理中")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "ログイン情報の削除が完了しました" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/ログイン情報は削除済みです/)).toBeInTheDocument();
  });

  it("失敗は状態ラベルと再試行操作で区別し、再試行中は操作を止める", async () => {
    const user = userEvent.setup();
    let finishRetry: (() => void) | undefined;
    const retryMutation = vi.fn().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishRetry = resolve;
        }),
    );
    useMutationMock.mockReturnValue(retryMutation);
    useQueryMock.mockReturnValue({ status: "failed", nextRetryAt: null });

    renderWithProviders(<AccountDeletionStatusPage />);

    expect(screen.getByText("失敗")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "アカウントを削除できませんでした" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/もう一度試すことができます/)).toBeInTheDocument();
    expect(screen.queryByText(/内部エラー/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "もう一度試す" }));
    expect(retryMutation).toHaveBeenCalledWith({});
    expect(screen.getByRole("button", { name: "再試行を開始しています…" })).toBeDisabled();

    if (!finishRetry) throw new Error("再試行が開始されませんでした");
    finishRetry();
    expect(await screen.findByRole("button", { name: "もう一度試す" })).toBeEnabled();
  });
});
