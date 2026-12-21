import { screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectDocumentCssText } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { createNavItems } from "../lib/navigationConfig";
import { AppBottomNav } from "./AppBottomNav";

const { useReducedMotionMock } = vi.hoisted(() => ({ useReducedMotionMock: vi.fn() }));

vi.mock("framer-motion", () => ({
  useReducedMotion: () => useReducedMotionMock(),
}));

function renderBottomNav(pathname = "/") {
  return renderWithProviders(
    <MemoryRouter initialEntries={[pathname]}>
      <AppBottomNav navItems={createNavItems()} />
    </MemoryRouter>,
  );
}

describe("AppBottomNav", () => {
  beforeEach(() => {
    useReducedMotionMock.mockReturnValue(false);
  });

  it("使い方を除いた4件のアクセシブルな名前を表示する", () => {
    renderBottomNav();

    const bottomNav = screen.getByRole("navigation", { name: "ボトムナビゲーション" });
    expect(
      within(bottomNav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["ホーム", "入力", "履歴", "設定"]);
    expect(within(bottomNav).queryByRole("link", { name: "使い方" })).not.toBeInTheDocument();
  });

  it("現在の行き先に aria-current・太字・色だけでない選択目印を付ける", () => {
    renderBottomNav("/weeks/current/input");

    const bottomNav = screen.getByRole("navigation", { name: "ボトムナビゲーション" });
    const inputLink = within(bottomNav).getByRole("link", { name: "入力" });
    const homeLink = within(bottomNav).getByRole("link", { name: "ホーム" });

    expect(inputLink).toHaveAttribute("aria-current", "page");
    expect(inputLink.querySelector(".app-bottom-nav-current-indicator")).not.toBeNull();
    expect(within(inputLink).getByText("入力")).toHaveStyle("font-weight: 800");
    expect(homeLink).not.toHaveAttribute("aria-current");
    expect(homeLink.querySelector(".app-bottom-nav-current-indicator")).toBeNull();
  });

  it("設定配下では設定リンクを現在の行き先にする", () => {
    renderBottomNav("/export");

    const bottomNav = screen.getByRole("navigation", { name: "ボトムナビゲーション" });
    expect(within(bottomNav).getByRole("link", { name: "設定" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("prefers-reduced-motion のとき選択状態の切り替えアニメーションを止める", () => {
    useReducedMotionMock.mockReturnValue(true);

    renderBottomNav();

    expect(collectDocumentCssText()).toMatch(
      /\.MuiBottomNavigationAction-root[^{}]*\{[^}]*transition:\s*none/,
    );
  });
});
