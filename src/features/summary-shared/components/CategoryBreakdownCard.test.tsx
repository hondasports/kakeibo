import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { collectDocumentCssText, findEmotionClassName } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { CategoryBreakdownCard } from "./CategoryBreakdownCard";

const categories = [
  {
    categoryId: "food",
    categoryName: "食費",
    categoryColor: "#123456",
    totalAmountYen: 1200,
    count: 2,
  },
];

describe("CategoryBreakdownCard", () => {
  it("読み込み中はスケルトンを表示する", () => {
    renderWithProviders(
      <CategoryBreakdownCard byCategory={[]} count={0} isLoading totalAmountYen={0} />,
    );

    expect(document.querySelectorAll(".MuiSkeleton-root")).toHaveLength(3);
    expect(screen.queryByText("まだレシートがありません")).not.toBeInTheDocument();
  });

  it("入力がない場合は指定した空状態メッセージを表示する", () => {
    renderWithProviders(
      <CategoryBreakdownCard
        byCategory={[]}
        count={0}
        emptyMessage="この週の支出はありません"
        isLoading={false}
        showPercentage
        title="支出カテゴリ"
        totalAmountYen={0}
      />,
    );

    expect(screen.getByRole("heading", { name: "支出カテゴリ" })).toBeInTheDocument();
    expect(screen.getByText("この週の支出はありません")).toBeInTheDocument();
    expect(screen.getByText("金額 (円)")).toBeInTheDocument();
  });

  it("カテゴリ別の件数と金額を表示し、合計0円なら割合バーを表示しない", () => {
    renderWithProviders(
      <CategoryBreakdownCard
        byCategory={categories}
        count={1}
        isLoading={false}
        totalAmountYen={0}
      />,
    );

    expect(screen.getByText("食費")).toBeInTheDocument();
    expect(
      screen.getByText((_, element) => element?.getAttribute("data-value") === "2件"),
    ).toBeInTheDocument();
    expect(
      screen.getByText((_, element) => element?.getAttribute("data-value") === "1,200円"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("割合表示では金額・割合・プログレスバーを表示する", () => {
    renderWithProviders(
      <CategoryBreakdownCard
        byCategory={categories}
        count={2}
        isLoading={false}
        showPercentage
        totalAmountYen={2400}
      />,
    );

    expect(
      screen.getByText((_, element) => element?.getAttribute("data-value") === "1,200円"),
    ).toBeInTheDocument();
    expect(screen.getByText("(50%)")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "食費の割合" })).toHaveAttribute(
      "aria-valuenow",
      "50",
    );
    expect(
      screen.getByText((_, element) => element?.getAttribute("data-value") === "2件"),
    ).toHaveTextContent("2件");
  });

  it("既定ではPaperのpanel構造を維持する", () => {
    const { container } = renderWithProviders(
      <CategoryBreakdownCard
        byCategory={categories}
        count={1}
        isLoading={false}
        totalAmountYen={1200}
      />,
    );

    const root = container.firstElementChild;
    expect(root).toHaveClass("paper-panel");
    expect(root).toHaveClass("MuiPaper-root");
    expect(root?.tagName).toBe("DIV");
    expect(root?.childElementCount).toBe(1);
    expect(root?.firstElementChild?.tagName).toBe("DIV");
  });

  it("surface=flatではPaperを使わず、上罫線とフラットな余白にする", () => {
    const { container } = renderWithProviders(
      <CategoryBreakdownCard
        byCategory={categories}
        count={1}
        isLoading={false}
        surface="flat"
        totalAmountYen={1200}
      />,
    );

    const root = container.firstElementChild;
    expect(root).not.toBeNull();
    expect(root).not.toHaveClass("paper-panel");
    expect(root).not.toHaveClass("MuiPaper-root");
    expect(root?.tagName).toBe("SECTION");
    expect(
      findEmotionClassName(root!, "border-top:\\s*1px solid var\\(--color-border-subtle\\)"),
    ).toBeTruthy();
    const content = root!.firstElementChild;
    expect(content).not.toBeNull();
    expect(findEmotionClassName(content!, "padding:\\s*var\\(--space-md\\) 0 0")).toBeTruthy();
  });

  it("showAmountHeaderとdataTestIdをsurface=flatでも明示指定できる", () => {
    const { container } = renderWithProviders(
      <CategoryBreakdownCard
        byCategory={categories}
        count={2}
        dataTestId="category-breakdown-flat"
        isLoading={false}
        showAmountHeader
        showPercentage
        surface="flat"
        totalAmountYen={2400}
      />,
    );

    expect(container.firstElementChild).toHaveAttribute("data-testid", "category-breakdown-flat");
    expect(screen.getByText("金額 (円)")).toBeInTheDocument();
  });

  it("animated propでsurface既定の数字アニメーションを上書きできる", () => {
    const { rerender } = renderWithProviders(
      <CategoryBreakdownCard
        animated
        byCategory={categories}
        count={2}
        isLoading={false}
        surface="flat"
        totalAmountYen={2400}
      />,
    );

    expect(
      screen.getByText((_, element) => element?.getAttribute("data-value") === "2件"),
    ).toBeInTheDocument();

    rerender(
      <CategoryBreakdownCard
        animated={false}
        byCategory={categories}
        count={2}
        isLoading={false}
        totalAmountYen={2400}
      />,
    );

    expect(
      screen.queryByText((_, element) => element?.getAttribute("data-value") === "2件"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("2件")).toBeInTheDocument();
  });

  it("surface=flatでは年次の一覧構造・静止した表示・等幅数字を使う", () => {
    renderWithProviders(
      <CategoryBreakdownCard
        byCategory={categories}
        count={2}
        isLoading={false}
        showPercentage
        surface="flat"
        title="年間の支出カテゴリ"
        totalAmountYen={2400}
      />,
    );

    expect(screen.queryByText("金額 (円)")).not.toBeInTheDocument();
    const list = screen.getByRole("list", { name: "年間の支出カテゴリの内訳" });
    expect(list).toHaveAttribute("role", "list");
    expect(screen.getByText("食費")).toBeInTheDocument();
    expect(screen.getByText("2件")).toBeInTheDocument();
    const amount = screen.getByText("1,200円 (50%)");
    expect(amount).not.toHaveAttribute("data-value");
    expect(findEmotionClassName(amount, "font-variant-numeric:\\s*tabular-nums")).toBeTruthy();

    const progressbar = screen.getByRole("progressbar", { name: "食費の割合" });
    const progressClassName = Array.from(progressbar.classList).find((name) =>
      name.startsWith("css-"),
    );
    expect(progressClassName).toBeDefined();
    expect(collectDocumentCssText()).toMatch(
      new RegExp(`\\.${progressClassName} \\.MuiLinearProgress-bar\\s*\\{[^}]*transition:\\s*none`),
    );
  });
});
