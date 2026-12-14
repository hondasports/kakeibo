import { screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { UpdatesPage } from "./UpdatesPage";

describe("UpdatesPage", () => {
  test("shows the page title and empty state", () => {
    renderWithProviders(<UpdatesPage />);

    expect(screen.getByRole("heading", { name: "Suzumemoの更新履歴" })).toBeInTheDocument();
    expect(screen.getByText("まだ公開された更新履歴はありません。")).toBeInTheDocument();
  });

  test("shows the current app version", () => {
    renderWithProviders(<UpdatesPage />);

    expect(screen.getByText("Version local")).toBeInTheDocument();
  });

  test("provides links to the public pages footer", () => {
    renderWithProviders(<UpdatesPage />);

    expect(screen.getByRole("link", { name: "プライバシーポリシー" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: "利用規約" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "更新履歴" })).toHaveAttribute("href", "/updates");
  });

  test("keeps the brand lockup and does not frame the page in Paper", () => {
    const { container } = renderWithProviders(<UpdatesPage />);

    expect(screen.getByRole("img", { name: "Suzumemo スズメモ" })).toHaveAttribute(
      "src",
      "/suzumemo-logo-lockup.svg",
    );
    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    expect(container.querySelector(".paper-panel")).toBeNull();
  });

  test("makes footer navigation touch-friendly", () => {
    renderWithProviders(<UpdatesPage />);

    for (const name of ["プライバシーポリシー", "利用規約", "更新履歴", "GitHub"]) {
      const link = screen.getByRole("link", { name });
      // jsdomはinline-flexをflexへ正規化するため、タップ領域の寸法とflexの整列を確かめる。
      // inlineでの折り返しと実描画はE2E側で確かめる。
      expect(getComputedStyle(link).alignItems).toBe("center");
      expect(getComputedStyle(link).minHeight).toBe("44px");
      expect(getComputedStyle(link).minWidth).toBe("44px");
    }
  });
});
