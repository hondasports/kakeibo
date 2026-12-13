import { act, screen } from "@testing-library/react";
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

  it("Googleログインの開始に失敗したらユーザー向けの文言を表示する", async () => {
    // 本番想定（DEV=false）ではClerkの生エラーを見せず案内文を出す
    vi.stubEnv("DEV", false);
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });
    useSignInMock.mockReturnValue({
      isLoaded: true,
      signIn: { authenticateWithRedirect: vi.fn().mockRejectedValue(new Error("network")) },
    });
    const user = userEvent.setup();
    renderWithProviders(<App />);
    await user.click(screen.getByRole("button", { name: "Googleでログイン" }));
    expect(
      await screen.findByText(
        "Googleログインを開始できませんでした。通信状況を確認して、もう一度お試しください。",
      ),
    ).toBeInTheDocument();
    vi.unstubAllEnvs();
  });

  it("Clerkログイン後にConvex認証が読み込み中なら同期認証確認画面を表示する", () => {
    // Given: Clerkログイン済みでConvex認証が処理中
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: true });
    useConvexAuthMock.mockReturnValue({ isLoading: true, isAuthenticated: false });

    // When: アプリを表示する
    renderWithProviders(<App />);

    // Then: データ同期用のローディング表示になる
    expect(screen.getByRole("status", { name: "Convex認証状態を確認中" })).toBeInTheDocument();
    expect(screen.getByText("データ同期の認証状態を確認しています。")).toBeInTheDocument();
  });

  it("Clerkログイン済みでもConvex未認証なら設定エラーを表示する", () => {
    // Given: Clerkログインは完了したがConvex認証が成立していない
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: true });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: false });

    // When: アプリを表示する
    renderWithProviders(<App />);

    // Then: データ同期失敗の案内と再試行導線が表示される（開発者向け文言は出さない）
    expect(screen.getByText(/データ同期の準備に失敗しました/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "再読み込み" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "ログアウトしてログインし直す" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/CLERK_JWT_ISSUER_DOMAIN/)).not.toBeInTheDocument();
  });

  it("OAuth callback pathではClerkのリダイレクト完了画面を表示する", () => {
    // Given: Clerk OAuth callback URLで表示している
    window.history.pushState({}, "", "/sso-callback");

    // When: アプリを表示する
    renderWithProviders(<App />);

    // Then: callback専用画面が表示される
    expect(screen.getByRole("heading", { name: "Googleログインを処理中" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Googleログイン処理中" })).toBeInTheDocument();
    expect(screen.getByText("OAuth callback mock")).toBeInTheDocument();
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
  });

  it("アカウント初期化に失敗したらエラーと再試行導線を表示する", async () => {
    const retryInitialization = vi.fn();
    useInitializeUserMock.mockReturnValue({
      isInitializing: false,
      initializationError: true,
      retryInitialization,
    });
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: true });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: true });

    renderWithProviders(<App />);

    expect(screen.getByText(/アカウントの初期化に失敗しました/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "もう一度試す" }));
    expect(retryInitialization).toHaveBeenCalled();
  });

  it("OAuth callbackの処理が長引くとログイン画面へ戻る導線を表示する", () => {
    vi.useFakeTimers();
    window.history.pushState({}, "", "/sso-callback");

    renderWithProviders(<App />);
    act(() => {
      vi.advanceTimersByTime(20000);
    });

    expect(screen.getByText(/ログイン処理に時間がかかっています/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ログイン画面に戻る" })).toHaveAttribute("href", "/");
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
