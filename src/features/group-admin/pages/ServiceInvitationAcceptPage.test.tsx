import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { ServiceInvitationAcceptPage } from "./ServiceInvitationAcceptPage";

const {
  signInSsoMock,
  signUpFinalizeMock,
  signUpSsoMock,
  signUpTicketMock,
  signUpUpdateMock,
  useAuthMock,
  useClerkMock,
  useReducedMotionMock,
  useSearchParamsMock,
  useSignInMock,
  useSignUpMock,
} = vi.hoisted(() => ({
  signInSsoMock: vi.fn(),
  signUpFinalizeMock: vi.fn(),
  signUpSsoMock: vi.fn(),
  signUpTicketMock: vi.fn(),
  signUpUpdateMock: vi.fn(),
  useAuthMock: vi.fn(),
  useClerkMock: vi.fn(),
  useReducedMotionMock: vi.fn(),
  useSearchParamsMock: vi.fn(),
  useSignInMock: vi.fn(),
  useSignUpMock: vi.fn(),
}));

vi.mock("@clerk/react", () => ({
  useAuth: useAuthMock,
  useClerk: useClerkMock,
  useSignIn: useSignInMock,
  useSignUp: useSignUpMock,
}));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useSearchParams: useSearchParamsMock,
}));

vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framer-motion")>();
  return { ...actual, useReducedMotion: () => useReducedMotionMock() };
});

function renderPage() {
  return renderWithProviders(
    <MemoryRouter initialEntries={["/invitations/accept"]}>
      <Routes>
        <Route path="/invitations/accept" element={<ServiceInvitationAcceptPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function expectInvitationShell() {
  expect(screen.getByRole("img", { name: "Suzumemo スズメモ" })).toHaveAttribute(
    "src",
    "/suzumemo-logo-lockup.svg",
  );
  expect(screen.getByRole("list", { name: "はじめての流れ" })).toHaveTextContent(
    "1. サインイン2. グループを作る3. 最初の1件",
  );
  expect(screen.getByText("1. サインイン")).toHaveAttribute("aria-current", "step");
}

describe("ServiceInvitationAcceptPage", () => {
  beforeEach(() => {
    for (const mock of [
      signInSsoMock,
      signUpFinalizeMock,
      signUpSsoMock,
      signUpTicketMock,
      signUpUpdateMock,
    ]) {
      mock.mockReset();
    }
    signInSsoMock.mockResolvedValue({ error: null });
    signUpFinalizeMock.mockResolvedValue({ error: null });
    signUpSsoMock.mockResolvedValue({ error: null });
    signUpTicketMock.mockResolvedValue({ error: null });
    signUpUpdateMock.mockResolvedValue({ error: null });
    useReducedMotionMock.mockReset();
    useReducedMotionMock.mockReturnValue(false);
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: false });
    useClerkMock.mockReturnValue({ signOut: vi.fn().mockResolvedValue(undefined) });
    useSearchParamsMock.mockImplementation(() => [
      new URLSearchParams("__clerk_ticket=ticket-001&__clerk_status=sign_up"),
    ]);
    useSignInMock.mockReturnValue({ signIn: { sso: signInSsoMock } });
    useSignUpMock.mockReturnValue({
      signUp: {
        finalize: signUpFinalizeMock,
        missingFields: [],
        sso: signUpSsoMock,
        status: "complete",
        ticket: signUpTicketMock,
        update: signUpUpdateMock,
      },
    });
  });

  it("ticketが無ければ、招待リンクを開き直すよう案内し、Clerkを呼ばない", () => {
    useSearchParamsMock.mockImplementation(() => [new URLSearchParams("")]);
    renderPage();

    expectInvitationShell();
    expect(screen.getByText(/招待リンクが見つかりませんでした/)).toBeInTheDocument();
    expect(signUpTicketMock).not.toHaveBeenCalled();
    expect(signUpFinalizeMock).not.toHaveBeenCalled();
  });

  it("ticket処理中は進捗を示し、ロゴと初回の流れを表示する", async () => {
    signUpTicketMock.mockImplementation(() => new Promise(() => {}));
    renderPage();

    expect(
      await screen.findByText("招待を処理しています。しばらくお待ちください。"),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "招待を処理しています。しばらくお待ちください。",
    );
    expect(screen.getByRole("progressbar", { name: "招待を処理中" })).toBeInTheDocument();
    expectInvitationShell();
  });

  it("prefers-reduced-motionではticket処理中の進捗バーを出さず静的な文言にする", async () => {
    useReducedMotionMock.mockReturnValue(true);
    signUpTicketMock.mockImplementation(() => new Promise(() => {}));
    renderPage();

    expect(
      await screen.findByText("招待を処理しています。しばらくお待ちください。"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expectInvitationShell();
  });

  it("未ログインでticketがあれば招待を消費し、登録後は /group/setup へ進む", async () => {
    const locationSpy = vi.spyOn(window, "location", "get").mockReturnValue({
      ...window.location,
      href: "",
    } as Location);
    signUpFinalizeMock.mockImplementation(async ({ navigate }) => {
      navigate({ decorateUrl: (url: string) => url });
      return { error: null };
    });

    renderPage();

    expect(document.querySelector("#clerk-captcha")).toBeInTheDocument();
    await waitFor(() => {
      expect(signUpTicketMock).toHaveBeenCalledWith({ ticket: "ticket-001" });
      expect(signUpFinalizeMock).toHaveBeenCalled();
      expect(window.location.href).toBe("/group/setup");
    });
    locationSpy.mockRestore();
  });

  it("既存アカウント向けのticket（sign_in）ならGoogleサインインへ進め、戻り先は /group/setup", async () => {
    useSearchParamsMock.mockImplementation(() => [
      new URLSearchParams("__clerk_ticket=ticket-001&__clerk_status=sign_in"),
    ]);
    renderPage();

    await waitFor(() =>
      expect(signInSsoMock).toHaveBeenCalledWith(
        expect.objectContaining({ redirectUrl: "/group/setup", strategy: "oauth_google" }),
      ),
    );
    expect(signUpTicketMock).not.toHaveBeenCalled();
  });

  it("追加情報が必要なら名前入力を表示し、入力後に更新して finalize する", async () => {
    const signUpResource = {
      finalize: signUpFinalizeMock,
      missingFields: ["first_name", "last_name"],
      sso: signUpSsoMock,
      status: "missing_requirements",
      ticket: signUpTicketMock,
      update: signUpUpdateMock,
    };
    signUpTicketMock.mockResolvedValue({
      error: null,
      missingFields: ["first_name", "last_name"],
    });
    signUpUpdateMock.mockImplementation(async () => {
      signUpResource.status = "complete";
      return { error: null };
    });
    useSignUpMock.mockReturnValue({ signUp: signUpResource });

    renderPage();

    await screen.findByRole("heading", { name: "招待を完了する" });
    expectInvitationShell();
    fireEvent.change(screen.getByRole("textbox", { name: /名/ }), { target: { value: "Taro" } });
    fireEvent.change(screen.getByRole("textbox", { name: /姓/ }), { target: { value: "Yamada" } });
    fireEvent.click(screen.getByRole("button", { name: "招待を完了する" }));

    await waitFor(() => {
      expect(signUpUpdateMock).toHaveBeenCalledWith({ firstName: "Taro", lastName: "Yamada" });
      expect(signUpFinalizeMock).toHaveBeenCalled();
    });
  });

  it("別アカウントでログイン中にticket付きで開いたら、操作するまでサインアウトしない", async () => {
    const signOutMock = vi.fn().mockResolvedValue(undefined);
    useAuthMock.mockReturnValue({ isLoaded: true, isSignedIn: true });
    useClerkMock.mockReturnValue({ signOut: signOutMock });

    renderPage();

    expect(screen.getByRole("heading", { name: "招待先のアカウントで続ける" })).toBeInTheDocument();
    expectInvitationShell();
    expect(signOutMock).not.toHaveBeenCalled();
    expect(signUpTicketMock).not.toHaveBeenCalled();

    const switchButton = screen.getByRole("button", { name: "アカウントを切り替える" });
    fireEvent.click(switchButton);
    await waitFor(() => expect(signOutMock).toHaveBeenCalledTimes(1));
    expect(signUpTicketMock).not.toHaveBeenCalled();
    expect(document.querySelector(".MuiTouchRipple-root")).toBeNull();
  });

  it("ticketの消費に失敗したら、リンクを開き直すよう案内する", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signUpTicketMock.mockRejectedValue(new Error("expired"));
    renderPage();

    expect(await screen.findByText(/招待リンクの認証を完了できませんでした/)).toBeInTheDocument();
    expectInvitationShell();
  });
});
