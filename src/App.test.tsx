import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "./test/render";
import App from "./App";
import { setSignOutState } from "./features/auth/hooks/signOutState";

const {
  useAuthMock,
  useActionMock,
  useClerkMock,
  useConvexAuthMock,
  useMutationMock,
  useQueryMock,
  useSignInMock,
  useUserMock,
  useInitializeUserMock,
} = vi.hoisted(() => ({
  useActionMock: vi.fn(),
  useAuthMock: vi.fn(),
  useClerkMock: vi.fn(),
  useConvexAuthMock: vi.fn(),
  useMutationMock: vi.fn(),
  useQueryMock: vi.fn(),
  useSignInMock: vi.fn(),
  useUserMock: vi.fn(),
  useInitializeUserMock: vi.fn(),
}));

vi.mock("@clerk/react", () => ({
  AuthenticateWithRedirectCallback: () => <div>OAuth callback mock</div>,
  useAuth: useAuthMock,
  useClerk: useClerkMock,
  useUser: useUserMock,
}));

vi.mock("@clerk/react/legacy", () => ({
  useSignIn: useSignInMock,
}));

vi.mock("./features/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./features/auth")>();
  return { ...actual, useInitializeUser: useInitializeUserMock };
});

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...actual,
    RouterProvider: () => <div data-testid="router-provider" />,
    createBrowserRouter: () => ({}) as never,
  };
});

vi.mock("convex/react", () => ({
  useAction: useActionMock,
  useConvexAuth: useConvexAuthMock,
  useMutation: useMutationMock,
  useQuery: useQueryMock,
}));

describe("App authentication states", () => {
  beforeEach(() => {
    setSignOutState({ pending: false, error: "" });
    window.history.pushState({}, "", "/");
    useAuthMock.mockReset();
    useConvexAuthMock.mockReset();
    useSignInMock.mockReset();
    useClerkMock.mockReset();
    useMutationMock.mockReset();
    useQueryMock.mockReset();
    useUserMock.mockReset();
    useSignInMock.mockReturnValue({
      isLoaded: true,
      signIn: {
        authenticateWithRedirect: vi.fn(),
      },
    });
    useClerkMock.mockReturnValue({
      openUserProfile: vi.fn(),
      signOut: vi.fn(),
    });
    useUserMock.mockReturnValue({ user: null });
    useInitializeUserMock.mockReturnValue({
      isInitializing: false,
      initializationError: false,
      retryInitialization: vi.fn(),
    });
  });

  it("ログアウト開始時はrouterと初期化queryを外す", () => {
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: true });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: true });
    useMutationMock.mockReturnValue(vi.fn().mockResolvedValue(undefined));
    renderWithProviders(<App />);
    expect(screen.getByTestId("router-provider")).toBeInTheDocument();
    useQueryMock.mockClear();
    act(() => setSignOutState({ pending: true, error: "" }));
    expect(screen.queryByTestId("router-provider")).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "ログアウト中" })).toBeInTheDocument();
    expect(useQueryMock).not.toHaveBeenCalled();
    act(() => setSignOutState({ pending: false, error: "" }));
  });

  it("Clerkの読み込み中は葉のロゴ付きローディング画面を表示する", () => {
    // Given: Clerkの認証状態がまだ読み込み中
    useAuthMock.mockReturnValue({ isLoaded: false, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    // When: アプリを表示する
    renderWithProviders(<App />);

    // Then: ロゴの葉を含むアクセシブルなローディング表示になる
    expect(screen.getByRole("status", { name: "ログイン状態を確認中" })).toBeInTheDocument();
    expect(screen.getAllByTestId("suzumemo-loading-leaf")).toHaveLength(2);
    expect(screen.getAllByTestId("suzumemo-loading-wordmark-letter")).toHaveLength(8);
    expect(screen.getAllByTestId("suzumemo-loading-subtitle-letter")).toHaveLength(4);
    expect(screen.queryByTestId("suzumemo-loading-dot")).not.toBeInTheDocument();
    expect(screen.getByText("ログイン状態を確認しています。")).toBeInTheDocument();
  });

  it("未ログインではGoogleログイン画面を表示する", () => {
    // Given: Clerkは読み込み済みだが未ログイン
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    // When: アプリを表示する
    renderWithProviders(<App />);

    // Then: Googleログイン導線が表示される
    expect(screen.getByAltText("Suzumemo スズメモ")).toBeInTheDocument();
    expect(screen.getByText("小さな支出と日々のメモを、軽く残せます。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Googleでログイン" })).toBeEnabled();
    expect(screen.getByText("1. サインイン")).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("list", { name: "はじめての流れ" })).toHaveTextContent(
      "1. サインイン2. グループを作る3. 最初の1件",
    );
    expect(screen.getByText("© 2026 Tatsuya Miyamoto")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "プライバシーポリシー" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: "利用規約" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/hondasports",
    );
  });

  it("サインイン画面では招待制の利用条件を案内する", () => {
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });
    renderWithProviders(<App />);
    expect(
      screen.getByText(
        "招待を受けた方は、同じボタンからGoogleアカウントで登録へ進めます（招待制です）。",
      ),
    ).toBeInTheDocument();
  });

  it("Googleログインの開始に失敗したら本番ではユーザー向けの文言だけを表示する", async () => {
    // 本番想定（DEV=false）ではClerkの生エラーを見せず案内文を出す
    vi.stubEnv("DEV", false);
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });
    useSignInMock.mockReturnValue({
      isLoaded: true,
      signIn: {
        authenticateWithRedirect: vi.fn().mockRejectedValue({
          errors: [{ longMessage: "Raw clerk sign-in error" }],
        }),
      },
    });
    const user = userEvent.setup();
    renderWithProviders(<App />);
    await user.click(screen.getByRole("button", { name: "Googleでログイン" }));
    expect(
      await screen.findByText(
        "Googleログインを開始できませんでした。通信状況を確認して、もう一度お試しください。",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Raw clerk sign-in error")).not.toBeInTheDocument();
    vi.unstubAllEnvs();
  });

  it("Googleログインの開始に失敗したら開発環境ではClerkの生エラーを表示する", async () => {
    vi.stubEnv("DEV", true);
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });
    useSignInMock.mockReturnValue({
      isLoaded: true,
      signIn: {
        authenticateWithRedirect: vi.fn().mockRejectedValue({
          errors: [{ longMessage: "Raw clerk sign-in error" }],
        }),
      },
    });
    const user = userEvent.setup();
    renderWithProviders(<App />);
    await user.click(screen.getByRole("button", { name: "Googleでログイン" }));
    expect(await screen.findByText("Raw clerk sign-in error")).toBeInTheDocument();
    vi.unstubAllEnvs();
  });

  it("Clerkログイン後にConvex認証が読み込み中なら同期認証確認画面を表示する", () => {
    // Given: Clerkログイン済みでConvex認証が処理中
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: true });
    useConvexAuthMock.mockReturnValue({ isLoading: true, isAuthenticated: false });

    // When: アプリを表示する
    renderWithProviders(<App />);

    // Then: データ同期用のローディング表示になる
    expect(screen.getByRole("status", { name: "データ同期を確認中" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "データ同期を確認中", level: 2 }),
    ).toBeInTheDocument();
    expect(screen.getByText("データ同期の認証状態を確認しています。")).toBeInTheDocument();
  });

  it("Clerkログイン済みでもConvex未認証ならデータ同期失敗を状態画面で表示する", () => {
    // Given: Clerkログインは完了したがConvex認証が成立していない
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: true });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    // When: アプリを表示する
    const { container } = renderWithProviders(<App />);

    // Then: 状態ラベル・見出し・説明と2つの再試行導線が表示される（開発者向け文言は出さない）
    const main = container.querySelector("main");
    expect(main).not.toBeNull();
    expect(main).toContainElement(screen.getByRole("alert"));
    const statusPage = within(main as HTMLElement);
    expect(statusPage.getByText("失敗")).toBeInTheDocument();
    expect(
      statusPage.getByRole("heading", { name: "データ同期の準備に失敗しました", level: 1 }),
    ).toBeInTheDocument();
    expect(
      statusPage.getByText(
        "ログインは完了しています。時間をおいて再読み込みするか、一度ログアウトしてログインし直してください。",
      ),
    ).toBeInTheDocument();
    expect(statusPage.getByRole("button", { name: "再読み込み" })).toBeInTheDocument();
    expect(
      statusPage.getByRole("button", { name: "ログアウトしてログインし直す" }),
    ).toBeInTheDocument();
    expect(main?.querySelectorAll(".MuiButton-root")).toHaveLength(2);
    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    expect(container.querySelector(".paper-panel")).toBeNull();
    expect(screen.queryByText(/CLERK_JWT_ISSUER_DOMAIN/)).not.toBeInTheDocument();
  });

  it("OAuth callback pathではClerkのリダイレクト完了画面を状態画面で表示する", () => {
    // Given: Clerk OAuth callback URLで表示している
    window.history.pushState({}, "", "/sso-callback");

    // When: アプリを表示する
    const { container } = renderWithProviders(<App />);

    // Then: 待ち状態であることが状態ラベルと見出しで分かり、操作はまだ出ない
    expect(screen.getByText("処理中")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Googleログインを処理中", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Googleログイン処理中" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Suzumemo スズメモ" })).toBeInTheDocument();
    expect(screen.getByText("OAuth callback mock")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "ログイン画面に戻る" })).not.toBeInTheDocument();
    expect(container.querySelector("main .MuiButton-root")).toBeNull();
    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    expect(container.querySelector(".paper-panel")).toBeNull();
    expect(container.querySelector(".MuiAlert-root")).toBeNull();
  });

  it("Convex未認証画面ではログアウトしてログインし直せる", async () => {
    const signOut = vi.fn().mockResolvedValue(undefined);
    useClerkMock.mockReturnValue({ signOut });
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: true });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    renderWithProviders(<App />);

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "ログアウトしてログインし直す" }));
    expect(signOut).toHaveBeenCalledWith({ redirectUrl: "/" });
    expect(screen.getByRole("button", { name: "ログアウトしています" })).toBeDisabled();
  });

  it("アカウント初期化に失敗したら失敗状態と1つの再試行導線を状態画面で表示する", async () => {
    const retryInitialization = vi.fn();
    useInitializeUserMock.mockReturnValue({
      isInitializing: false,
      initializationError: true,
      retryInitialization,
    });
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: true });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: true });

    const { container } = renderWithProviders(<App />);

    const main = container.querySelector("main");
    expect(main).not.toBeNull();
    expect(main).toContainElement(screen.getByRole("alert"));
    const statusPage = within(main as HTMLElement);
    expect(statusPage.getByText("失敗")).toBeInTheDocument();
    expect(
      statusPage.getByRole("heading", { name: "アカウントの初期化に失敗しました", level: 1 }),
    ).toBeInTheDocument();
    expect(
      statusPage.getByText("通信状況を確認して、もう一度お試しください。"),
    ).toBeInTheDocument();
    expect(main?.querySelectorAll(".MuiButton-root")).toHaveLength(1);
    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    expect(container.querySelector(".paper-panel")).toBeNull();

    await userEvent.setup().click(statusPage.getByRole("button", { name: "もう一度試す" }));
    expect(retryInitialization).toHaveBeenCalled();
  });

  it("OAuth callbackの処理が長引くとログイン画面へ戻る導線を文字で表示する", () => {
    vi.useFakeTimers();
    window.history.pushState({}, "", "/sso-callback");

    const { container } = renderWithProviders(<App />);
    act(() => {
      vi.advanceTimersByTime(19999);
    });
    expect(screen.queryByRole("link", { name: "ログイン画面に戻る" })).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(
      screen.getByText(
        "ログイン処理に時間がかかっています。この画面が進まない場合は、ログイン画面からもう一度お試しください。",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ログイン画面に戻る" })).toHaveAttribute("href", "/");
    expect(container.querySelectorAll("main .MuiButton-root")).toHaveLength(1);
    expect(container.querySelector(".MuiAlert-root")).toBeNull();
    vi.useRealTimers();
  });

  it("招待受け入れpathでは未ログインでもルーターを表示する", () => {
    // Given: Clerkは読み込み済みだが未ログイン
    window.history.pushState({}, "", "/group/invitations/accept?token=invite-token");
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    // When: アプリを表示する
    renderWithProviders(<App />);

    // Then: 招待受け入れページへ到達できるように、通常の未ログイン画面ではなくルーターへ渡す
    expect(screen.getByTestId("router-provider")).toBeInTheDocument();
  });

  it("プライバシーポリシーpathでは未ログインでもルーターを表示する", () => {
    window.history.pushState({}, "", "/privacy");
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    renderWithProviders(<App />);

    expect(screen.getByTestId("router-provider")).toBeInTheDocument();
  });

  it("未ログイン画面からプライバシーポリシーへのリンクを表示する", () => {
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    renderWithProviders(<App />);

    expect(screen.getByRole("link", { name: "プライバシーポリシー" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: "利用規約" })).toHaveAttribute("href", "/terms");
  });

  it("利用規約pathでは未ログインでもルーターを表示する", () => {
    window.history.pushState({}, "", "/terms");
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    renderWithProviders(<App />);

    expect(screen.getByTestId("router-provider")).toBeInTheDocument();
  });

  it("存在しないpathでは未ログインでもルーターを表示する", () => {
    window.history.pushState({}, "", "/this-page-does-not-exist");
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    renderWithProviders(<App />);

    expect(screen.getByTestId("router-provider")).toBeInTheDocument();
  });

  it("年次サマリーpathでは未ログインならサインイン画面を表示する", () => {
    window.history.pushState({}, "", "/years/2026");
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    renderWithProviders(<App />);

    expect(screen.getByRole("button", { name: "Googleでログイン" })).toBeInTheDocument();
    expect(screen.queryByTestId("router-provider")).not.toBeInTheDocument();
  });

  it("メンテナンスモードでは通常ページにメンテナンス画面を表示する", () => {
    vi.stubEnv("VITE_APP_MAINTENANCE_MODE", "true");
    window.history.pushState({}, "", "/");
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    renderWithProviders(<App />);

    expect(screen.getByRole("heading", { name: "ただいまメンテナンス中です" })).toBeInTheDocument();
    vi.unstubAllEnvs();
  });

  it("メンテナンスモードでもプライバシーポリシーはルーター経由で表示する", () => {
    vi.stubEnv("VITE_APP_MAINTENANCE_MODE", "true");
    window.history.pushState({}, "", "/privacy");
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    renderWithProviders(<App />);

    expect(screen.getByTestId("router-provider")).toBeInTheDocument();
    vi.unstubAllEnvs();
  });
});
