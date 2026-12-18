import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { collectEmotionDeclarations } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { NavigationBrandLink } from "./NavigationBrandLink";
import { NavigationListItemButton } from "./NavigationListItemButton";

function renderWithRouter(ui: ReactElement) {
  return renderWithProviders(<MemoryRouter>{ui}</MemoryRouter>);
}

const item = {
  icon: <span data-testid="nav-icon" />,
  label: "入力",
  path: "/input",
};

describe("NavigationBrandLink", () => {
  it("アプリ側はminHeightなしでアプリ名とリンク先を表示する", () => {
    renderWithRouter(<NavigationBrandLink subtitle="スズメモ" to="/" />);

    const link = screen.getByRole("link", { name: /Suzumemo/ });
    expect(link).toHaveAttribute("href", "/");
    expect(within(link).getByText("スズメモ")).toBeInTheDocument();
    expect(link.querySelector('img[src="/suzumemo-app-icon.svg"]')).toBeInTheDocument();
    expect(collectEmotionDeclarations(link)).not.toMatch(/min-height:/);
  });

  it("管理側はsubtitleとminHeightをpropsで切り替える", () => {
    renderWithRouter(<NavigationBrandLink minHeight="44px" subtitle="管理コンソール" to="/" />);

    const link = screen.getByRole("link", { name: /Suzumemo/ });
    expect(within(link).getByText("管理コンソール")).toBeInTheDocument();
    expect(collectEmotionDeclarations(link)).toMatch(/min-height:\s*44px/);
  });
});

describe("NavigationListItemButton", () => {
  it("standardではマーカーを出さず、現在位置とclick操作を管理画面向けに保つ", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    renderWithRouter(<NavigationListItemButton item={item} onClick={onClick} selected />);

    const link = screen.getByRole("link", { name: "入力" });
    expect(link).toHaveAttribute("href", "/input");
    expect(link).toHaveAttribute("aria-current", "page");
    expect(link.querySelector(".app-nav-current-marker")).toBeNull();
    expect(within(link).getByText("入力")).toBeInTheDocument();

    await user.click(link);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("sidebarの開いた状態ではラベルと開状態用の選択マーカーを表示する", () => {
    renderWithRouter(
      <NavigationListItemButton
        item={item}
        selected
        showCurrentMarker
        tooltip={{ disabled: true, title: item.label }}
        variant="sidebar"
      />,
    );

    const link = screen.getByRole("link", { name: "入力" });
    expect(within(link).getByText("入力")).toBeInTheDocument();
    const marker = link.querySelector(".app-nav-current-marker");
    expect(marker).not.toBeNull();
    const declarations = collectEmotionDeclarations(marker as Element);
    expect(declarations).toMatch(/left:\s*46px/);
    expect(declarations).toMatch(/width:\s*32px/);
    expect(declarations).toMatch(/transform:\s*none/);
  });

  it("sidebarの閉じた状態ではラベルを畳んでもアクセシブルな名前と中央マーカーを保つ", () => {
    renderWithRouter(
      <NavigationListItemButton
        collapsed
        item={item}
        selected
        showCurrentMarker
        tooltip={{ disabled: false, title: item.label }}
        variant="sidebar"
      />,
    );

    const link = screen.getByRole("link", { name: "入力" });
    expect(screen.queryByText("入力")).not.toBeInTheDocument();
    const marker = link.querySelector(".app-nav-current-marker");
    expect(marker).not.toBeNull();
    const declarations = collectEmotionDeclarations(marker as Element);
    expect(declarations).toMatch(/left:\s*50%/);
    expect(declarations).toMatch(/width:\s*24px/);
    expect(declarations).toMatch(/transform:\s*translateX\(-50%\)/);
  });

  it("未選択では選択マーカーを出さない", () => {
    renderWithRouter(
      <NavigationListItemButton item={item} selected={false} showCurrentMarker variant="sidebar" />,
    );

    const link = screen.getByRole("link", { name: "入力" });
    expect(link).not.toHaveAttribute("aria-current");
    expect(link.querySelector(".app-nav-current-marker")).toBeNull();
  });
});
