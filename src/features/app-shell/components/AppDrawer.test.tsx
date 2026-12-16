import { screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectDocumentCssText } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { createNavItems } from "../lib/navigationConfig";
import { AppDrawer } from "./AppDrawer";

const { useReducedMotionMock } = vi.hoisted(() => ({ useReducedMotionMock: vi.fn() }));

vi.mock("framer-motion", () => ({
  useReducedMotion: () => useReducedMotionMock(),
}));

function renderDrawer({ pathname = "/", sidebarOpen = true } = {}) {
  return renderWithProviders(
    <MemoryRouter initialEntries={[pathname]}>
      <AppDrawer navItems={createNavItems()} onToggleSidebar={vi.fn()} sidebarOpen={sidebarOpen} />
    </MemoryRouter>,
  );
}

describe("AppDrawer", () => {
  beforeEach(() => {
    useReducedMotionMock.mockReturnValue(false);
  });

  it("現在の行き先に aria-current・太字・色だけでない選択目印を付ける", () => {
    renderDrawer({ pathname: "/" });

    const drawer = screen.getByRole("navigation", { name: "サイドメニュー" });
    const homeLink = within(drawer).getByRole("link", { name: "ホーム" });
    const inputLink = within(drawer).getByRole("link", { name: "入力" });

    expect(homeLink).toHaveAttribute("aria-current", "page");
    expect(homeLink.querySelector(".app-nav-current-marker")).not.toBeNull();
    expect(within(homeLink).getByText("ホーム")).toHaveStyle("font-weight: 800");
    expect(inputLink).not.toHaveAttribute("aria-current");
    expect(inputLink.querySelector(".app-nav-current-marker")).toBeNull();
  });

  it("開いた状態でロゴと Suzumemo の名前を表示する", () => {
    renderDrawer();

    const drawer = screen.getByRole("navigation", { name: "サイドメニュー" });
    expect(drawer.querySelector('img[src="/suzumemo-app-icon.svg"]')).toBeInTheDocument();
    expect(within(drawer).getByText("Suzumemo")).toBeInTheDocument();
    expect(within(drawer).getByText("スズメモ")).toBeInTheDocument();
  });

  it("閉じた状態でもアクセシブルな名前と現在位置を保つ", () => {
    renderDrawer({ pathname: "/", sidebarOpen: false });

    const drawer = screen.getByRole("navigation", { name: "サイドメニュー" });
    const homeLink = within(drawer).getByRole("link", { name: "ホーム" });
    expect(homeLink).toHaveAttribute("aria-current", "page");
    expect(homeLink.querySelector(".app-nav-current-marker")).not.toBeNull();
  });

  it("履歴配下では履歴リンクを現在の行き先にする", () => {
    renderDrawer({ pathname: "/months/2026-12" });

    const drawer = screen.getByRole("navigation", { name: "サイドメニュー" });
    expect(within(drawer).getByRole("link", { name: "履歴" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("prefers-reduced-motion のとき開閉の幅アニメーションを止める", () => {
    useReducedMotionMock.mockReturnValue(true);

    renderDrawer();

    expect(collectDocumentCssText()).toMatch(/\.MuiDrawer-paper[^{}]*\{[^}]*transition:\s*none/);
  });
});
