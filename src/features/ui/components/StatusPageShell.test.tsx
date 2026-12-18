import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { collectEmotionDeclarations } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { StatusPageShell } from "./StatusPageShell";
import { SuzumemoLogoLockup } from "./SuzumemoLogoLockup";

describe("SuzumemoLogoLockup", () => {
  it("状態画面の既定幅でロゴを表示する", () => {
    renderWithProviders(<SuzumemoLogoLockup />);

    const logo = screen.getByRole("img", { name: "Suzumemo スズメモ" });
    expect(logo).toHaveAttribute("src", "/suzumemo-logo-lockup.svg");
    expect(collectEmotionDeclarations(logo)).toMatch(/width:\s*min\(180px, 60vw\)/);
  });

  it("招待画面の幅と中央寄せをpropsで切り替える", () => {
    renderWithProviders(<SuzumemoLogoLockup centered width="min(220px, 72vw)" />);

    const declarations = collectEmotionDeclarations(
      screen.getByRole("img", { name: "Suzumemo スズメモ" }),
    );
    expect(declarations).toMatch(/width:\s*min\(220px, 72vw\)/);
    expect(declarations).toMatch(/margin-left:\s*auto/);
    expect(declarations).toMatch(/margin-right:\s*auto/);
  });
});

describe("StatusPageShell", () => {
  it("ブランド・見出し・children・下部内容・footerを状態画面の順序で表示する", () => {
    renderWithProviders(
      <StatusPageShell
        bottomContent={<div data-testid="bottom-content" />}
        className="public-status-screen"
        description="状態の説明です。"
        footer={<footer data-testid="status-footer" />}
        label="状態ラベル"
        title="状態の見出し"
      >
        <div data-testid="status-children" />
      </StatusPageShell>,
    );

    expect(screen.getByRole("main")).toHaveClass("auth-screen", "public-status-screen");
    expect(screen.getByRole("img", { name: "Suzumemo スズメモ" })).toBeInTheDocument();
    expect(screen.getByText("状態ラベル")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "状態の見出し" })).toBeInTheDocument();
    expect(screen.getByText("状態の説明です。")).toBeInTheDocument();

    const children = screen.getByTestId("status-children");
    const bottomContent = screen.getByTestId("bottom-content");
    expect(
      children.compareDocumentPosition(bottomContent) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      bottomContent.compareDocumentPosition(screen.getByTestId("status-footer")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("live指定時だけ内容領域をpoliteなlive regionにし、ブランドを差し替えられる", () => {
    const { container } = renderWithProviders(
      <StatusPageShell
        brandVisual={<div data-testid="custom-brand" />}
        component="div"
        description="状態の説明です。"
        label="状態ラベル"
        live
        role="status"
        title="状態の見出し"
      />,
    );

    const liveRegion = container.querySelector('[aria-live="polite"]');
    expect(liveRegion).toHaveAttribute("aria-atomic", "true");
    expect(liveRegion).toHaveAttribute("role", "status");
    expect(screen.getByTestId("custom-brand")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Suzumemo スズメモ" })).not.toBeInTheDocument();
    expect(container.querySelector("main")).toBeNull();
  });

  it("footerを渡さない利用ではfooterを出さない", () => {
    const { container } = renderWithProviders(
      <StatusPageShell description="状態の説明です。" label="状態ラベル" title="状態の見出し" />,
    );

    expect(container.querySelector("footer")).toBeNull();
  });
});
