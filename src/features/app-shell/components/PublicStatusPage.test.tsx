import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { PublicStatusPage } from "./PublicStatusPage";

describe("PublicStatusPage", () => {
  it("状態ラベル・ロゴ・タイトル・説明・主ボタンと日本語フッターを枠なしで表示する", () => {
    const { container } = renderWithProviders(
      <PublicStatusPage
        description="説明文です。"
        label="404 Not Found"
        primaryAction={{ label: "ホームへ戻る", href: "/" }}
        title="お探しのページは見つかりませんでした"
      />,
    );

    expect(screen.getByText("404 Not Found")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Suzumemo スズメモ" })).toHaveAttribute(
      "src",
      "/suzumemo-logo-lockup.svg",
    );
    expect(
      screen.getByRole("heading", { name: "お探しのページは見つかりませんでした" }),
    ).toBeInTheDocument();
    expect(screen.getByText("説明文です。")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ホームへ戻る" })).toHaveAttribute("href", "/");
    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    expect(container.querySelector(".paper-panel")).toBeNull();
    expect(container.querySelectorAll(".MuiButton-root")).toHaveLength(1);

    const copyright = screen.getByText(/© \d{4} Tatsuya Miyamoto/);
    const footerElement = copyright.closest("footer");
    expect(footerElement).not.toBeNull();
    const footer = within(footerElement as HTMLElement);
    expect(footer.getByRole("link", { name: "プライバシーポリシー" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(footer.getByRole("link", { name: "利用規約" })).toHaveAttribute("href", "/terms");
    expect(footer.getByRole("link", { name: "更新履歴" })).toHaveAttribute("href", "/updates");
    expect(footer.getByRole("link", { name: "GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/hondasports",
    );
  });

  it("ボタンアクションを実行できる", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();

    renderWithProviders(
      <PublicStatusPage
        description="説明文です。"
        label="エラーが発生しています"
        labelTone="error"
        primaryAction={{ label: "再読み込み", onClick }}
        title="画面をうまく表示できませんでした"
      />,
    );

    await user.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(onClick).toHaveBeenCalled();
  });

  it("主ボタンを出さずにブランド表示だけを差し替えられる", () => {
    const { container } = renderWithProviders(
      <PublicStatusPage
        brandVisual={<div data-testid="custom-brand-visual" />}
        description="説明文です。"
        label="処理中"
        title="処理を待っています"
      />,
    );

    expect(screen.getByTestId("custom-brand-visual")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Suzumemo スズメモ" })).not.toBeInTheDocument();
    expect(container.querySelector(".MuiButton-root")).toBeNull();
  });

  it("第2ボタンを文字リンク調の副操作として実行できる", async () => {
    const onSecondaryClick = vi.fn();
    const user = userEvent.setup();

    const { container } = renderWithProviders(
      <PublicStatusPage
        description="説明文です。"
        label="失敗"
        labelTone="error"
        primaryAction={{ label: "再読み込み", onClick: vi.fn() }}
        secondaryAction={{ label: "ログアウトしてログインし直す", onClick: onSecondaryClick }}
        title="データ同期の準備に失敗しました"
      />,
    );

    expect(container.querySelectorAll(".MuiButton-root")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "ログアウトしてログインし直す" }));
    expect(onSecondaryClick).toHaveBeenCalled();
  });

  it("補助リンクを主ボタンの下の文字リンクとして表示する", () => {
    renderWithProviders(
      <PublicStatusPage
        description="説明文です。"
        label="エラーが発生しています"
        labelTone="error"
        primaryAction={{ label: "再読み込み", onClick: vi.fn() }}
        supportingLink={{ label: "ホームへ戻る", href: "/" }}
        title="画面をうまく表示できませんでした"
      />,
    );

    const primaryAction = screen.getByRole("button", { name: "再読み込み" });
    const supportingLink = screen.getByRole("link", { name: "ホームへ戻る" });
    expect(supportingLink).toHaveAttribute("href", "/");
    expect(screen.queryByRole("button", { name: "ホームへ戻る" })).not.toBeInTheDocument();
    expect(
      primaryAction.compareDocumentPosition(supportingLink) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
