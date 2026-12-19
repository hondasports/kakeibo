import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { findEmotionClassName } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { MonthlyMetricsPanel } from "./MonthlyMetricsPanel";

describe("MonthlyMetricsPanel", () => {
  it("正の収支をプラス表記する", () => {
    renderWithProviders(
      <MonthlyMetricsPanel
        isLoading={false}
        netAmountYen={48800}
        totalAmountYen={1200}
        totalIncomeYen={50000}
      />,
    );

    expect(screen.getByLabelText("支出")).toHaveTextContent("1,200円");
    expect(screen.getByLabelText("収入")).toHaveTextContent("50,000円");
    expect(screen.getByLabelText("収支")).toHaveTextContent("+48,800円");
  });

  it("負の収支をマイナス表記する", () => {
    renderWithProviders(
      <MonthlyMetricsPanel
        isLoading={false}
        netAmountYen={-3500}
        totalAmountYen={6500}
        totalIncomeYen={3000}
      />,
    );

    expect(screen.getByLabelText("収支")).toHaveTextContent("−3,500円");
  });

  it("収支0円は符号を付けずに表示する", () => {
    renderWithProviders(
      <MonthlyMetricsPanel
        isLoading={false}
        netAmountYen={0}
        totalAmountYen={0}
        totalIncomeYen={0}
      />,
    );

    expect(screen.getByLabelText("収支")).toHaveTextContent("0円");
    expect(screen.getByLabelText("収支")).not.toHaveTextContent("+");
    expect(screen.getByLabelText("収支")).not.toHaveTextContent("−");
  });

  it("読み込み中は3つのスケルトンを表示する", () => {
    const { container } = renderWithProviders(
      <MonthlyMetricsPanel isLoading netAmountYen={0} totalAmountYen={0} totalIncomeYen={0} />,
    );

    expect(container.querySelectorAll('[data-testid="summary-stat-skeleton"]')).toHaveLength(3);
    expect(screen.getByLabelText("支出")).not.toHaveTextContent("円");
    expect(screen.queryByText("0円")).not.toBeInTheDocument();
  });

  it("値を左揃えで並べ、縦の区切り線を持たず、支出だけ大きく表示する", () => {
    renderWithProviders(
      <MonthlyMetricsPanel
        isLoading={false}
        netAmountYen={48800}
        totalAmountYen={1200}
        totalIncomeYen={50000}
      />,
    );

    const expense = screen.getByLabelText("支出");
    const income = screen.getByLabelText("収入");
    expect(expense).toHaveStyle({ textAlign: "left" });
    expect(income.parentElement).not.toHaveStyle({ borderLeft: "1px solid" });
    expect(findEmotionClassName(income, "border-left")).toBeUndefined();
    expect(expense).toHaveAttribute("data-prominent", "true");
    expect(income).not.toHaveAttribute("data-prominent");
  });

  it("showBudget のとき予算の消化率と残額を表示する", () => {
    renderWithProviders(
      <MonthlyMetricsPanel
        isLoading={false}
        monthlyBudgetYen={300000}
        netAmountYen={-100000}
        showBudget
        totalAmountYen={400000}
        totalIncomeYen={300000}
      />,
    );

    expect(screen.getByLabelText("月予算")).toBeInTheDocument();
    expect(screen.getByText(/100,000円 超過/)).toBeInTheDocument();
  });

  it("showBudget でない（過去月表示）は予算を表示しない", () => {
    renderWithProviders(
      <MonthlyMetricsPanel
        isLoading={false}
        monthlyBudgetYen={300000}
        netAmountYen={-100000}
        totalAmountYen={400000}
        totalIncomeYen={300000}
      />,
    );

    expect(screen.queryByLabelText("月予算")).not.toBeInTheDocument();
  });

  it("既定ではPaperのpanel構造を維持する", () => {
    const { container } = renderWithProviders(
      <MonthlyMetricsPanel
        isLoading={false}
        netAmountYen={0}
        totalAmountYen={0}
        totalIncomeYen={0}
      />,
    );

    const root = container.firstElementChild;
    expect(root).toHaveClass("paper-panel");
    expect(root).toHaveClass("MuiPaper-root");
    expect(root).toHaveClass("monthly-summary-metrics");
    expect(root?.tagName).toBe("DIV");
    expect(root?.childElementCount).toBe(1);
    expect(root?.firstElementChild?.tagName).toBe("DIV");
  });

  it("surface=flatではPaperを使わず、上罫線とフラットな余白にする", () => {
    const { container } = renderWithProviders(
      <MonthlyMetricsPanel
        dataTestId="metrics-flat"
        isLoading={false}
        netAmountYen={0}
        surface="flat"
        totalAmountYen={0}
        totalIncomeYen={0}
      />,
    );

    const root = container.firstElementChild;
    expect(root).not.toBeNull();
    expect(root).not.toHaveClass("paper-panel");
    expect(root).not.toHaveClass("MuiPaper-root");
    expect(root).toHaveClass("monthly-summary-metrics");
    expect(root).toHaveAttribute("data-testid", "metrics-flat");
    expect(
      findEmotionClassName(root!, "border-top:\\s*1px solid var\\(--color-border-subtle\\)"),
    ).toBeTruthy();
    const content = root!.firstElementChild;
    expect(content).not.toBeNull();
    expect(findEmotionClassName(content!, "padding:\\s*var\\(--space-md\\) 0 0")).toBeTruthy();
  });
});
