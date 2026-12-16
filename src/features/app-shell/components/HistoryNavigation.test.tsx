import { screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  collectDocumentCssText,
  collectEmotionDeclarations,
  findEmotionClassName,
  mediaMinWidthRule,
} from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { HistoryNavigation } from "./HistoryNavigation";

const { useReducedMotionMock } = vi.hoisted(() => ({ useReducedMotionMock: vi.fn() }));

vi.mock("framer-motion", () => ({
  useReducedMotion: () => useReducedMotionMock(),
}));

const paths = {
  weekly: "/weeks/2026-06-15",
  monthly: "/months/2026-06",
  search: "/search",
};

function renderNavigation(initialEntry: string, overrides: Partial<typeof paths> = {}) {
  renderWithProviders(
    <MemoryRouter initialEntries={[initialEntry]}>
      <HistoryNavigation
        monthlyPath={overrides.monthly ?? paths.monthly}
        searchPath={overrides.search ?? paths.search}
        weeklyPath={overrides.weekly ?? paths.weekly}
      />
    </MemoryRouter>,
  );
}

describe("HistoryNavigation", () => {
  beforeEach(() => {
    useReducedMotionMock.mockReturnValue(false);
  });

  it("履歴メニュー内に週次・月次・履歴検索の3リンクを表示し、週次を選択する", () => {
    renderNavigation(paths.weekly);

    const navigation = screen.getByRole("navigation", { name: "履歴メニュー" });
    const links = within(navigation).getAllByRole("link");

    expect(links).toHaveLength(3);
    expect(links.map((link) => link.textContent)).toEqual([
      "週次サマリー",
      "月次サマリー",
      "履歴検索",
    ]);
    expect(within(navigation).getByRole("link", { name: "週次サマリー" })).toHaveAttribute(
      "href",
      paths.weekly,
    );
    expect(within(navigation).getByRole("link", { name: "月次サマリー" })).toHaveAttribute(
      "href",
      paths.monthly,
    );
    expect(within(navigation).getByRole("link", { name: "履歴検索" })).toHaveAttribute(
      "href",
      paths.search,
    );
    const weeklyLink = within(navigation).getByRole("link", { name: "週次サマリー" });
    const monthlyLink = within(navigation).getByRole("link", { name: "月次サマリー" });

    expect(weeklyLink).toHaveAttribute("aria-current", "page");
    expect(weeklyLink).not.toHaveClass("MuiButton-contained");
    expect(weeklyLink).not.toHaveClass("MuiButton-outlined");
    expect(weeklyLink).toHaveStyle("font-weight: 800");
    expect(weeklyLink.querySelector(".app-history-nav-current-indicator")).not.toBeNull();
    expect(monthlyLink).not.toHaveAttribute("aria-current");
    expect(monthlyLink).not.toHaveClass("MuiButton-contained");
    expect(monthlyLink).not.toHaveClass("MuiButton-outlined");
    expect(monthlyLink.querySelector(".app-history-nav-current-indicator")).toBeNull();
  });

  it("prefers-reduced-motion のとき選択状態の切り替えアニメーションを止める", () => {
    useReducedMotionMock.mockReturnValue(true);

    renderNavigation(paths.weekly);

    const weeklyLink = within(screen.getByRole("navigation", { name: "履歴メニュー" })).getByRole(
      "link",
      { name: "週次サマリー" },
    );
    expect(collectEmotionDeclarations(weeklyLink)).toMatch(/transition:\s*none/);
  });

  it("SP幅でも切替を1行3等分に並べ、PCでは従来のflex rowに戻す", () => {
    renderNavigation(paths.weekly);

    const navigation = screen.getByRole("navigation", { name: "履歴メニュー" });
    const links = within(navigation).getAllByRole("link");
    const row = links[0]?.parentElement;
    expect(row).toBeTruthy();

    const rowClassName = findEmotionClassName(row as Element, "grid-template-columns");
    expect(rowClassName).toBeTruthy();

    const css = collectDocumentCssText();
    expect(css).toMatch(mediaMinWidthRule(rowClassName!, "0px", "display:\\s*grid"));
    expect(css).toMatch(
      mediaMinWidthRule(
        rowClassName!,
        "0px",
        "grid-template-columns:[^;}]*repeat\\(3\\s*,\\s*minmax\\(0(?:px)?\\s*,\\s*1fr\\)",
      ),
    );
    expect(css).toMatch(mediaMinWidthRule(rowClassName!, "600px", "display:\\s*flex"));

    for (const link of links) {
      const linkClassName = findEmotionClassName(link, "min-width");
      expect(linkClassName).toBeTruthy();
      expect(css).toMatch(mediaMinWidthRule(linkClassName!, "0px", "min-width:\\s*0(?:px)?"));
    }
  });

  it("月次の選択日と検索のraw queryを導線に保持する", () => {
    renderNavigation("/months/2026-07?date=2026-07-10", {
      monthly: "/months/2026-07?date=2026-07-10",
    });

    const navigation = screen.getByRole("navigation", { name: "履歴メニュー" });
    expect(within(navigation).getByRole("link", { name: "月次サマリー" })).toHaveAttribute(
      "href",
      "/months/2026-07?date=2026-07-10",
    );
    expect(within(navigation).getByRole("link", { name: "月次サマリー" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    renderNavigation("/search?q=%E5%BA%97&from=2026-08-01", {
      search: "/search?q=%E5%BA%97&from=2026-08-01",
    });

    const searchNavigation = screen.getAllByRole("navigation", { name: "履歴メニュー" }).at(-1);
    expect(searchNavigation).toBeDefined();
    expect(
      within(searchNavigation as HTMLElement).getByRole("link", { name: "履歴検索" }),
    ).toHaveAttribute("href", "/search?q=%E5%BA%97&from=2026-08-01");
    expect(
      within(searchNavigation as HTMLElement).getByRole("link", { name: "履歴検索" }),
    ).toHaveAttribute("aria-current", "page");
  });
});
