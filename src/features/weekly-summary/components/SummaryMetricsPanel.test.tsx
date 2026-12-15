import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { designTokens } from "../../../designTokens";
import { renderWithProviders } from "../../../test/render";
import { SummaryMetricsPanel } from "./SummaryMetricsPanel";

describe("SummaryMetricsPanel", () => {
  it("合計支出・前週差・直前2週平均との増減率を表示する", () => {
    renderWithProviders(
      <SummaryMetricsPanel
        totalAmountYen={38_420}
        totalIncomeYen={300_000}
        previousDiff={-3_340}
        averageRate={-5}
      />,
    );

    expect(screen.getByText("合計支出")).toBeInTheDocument();
    expect(screen.getByText("合計収入")).toBeInTheDocument();
    expect(screen.getByText("38,420円")).toBeInTheDocument();
    expect(screen.getByText("300,000円")).toBeInTheDocument();
    expect(screen.getByText("−3,340円")).toBeInTheDocument();
    expect(screen.getByText("−5%")).toBeInTheDocument();
    expect(screen.getByLabelText("前週差")).toHaveTextContent("−3,340円");
    expect(screen.getByText("直前2週平均との増減率")).toBeInTheDocument();
  });

  it("合計支出だけを大きな値として示し、指標値を見出しにしない", () => {
    renderWithProviders(
      <SummaryMetricsPanel
        totalAmountYen={38_420}
        totalIncomeYen={300_000}
        previousDiff={-3_340}
        averageRate={-5}
      />,
    );

    const expenseValue = within(screen.getByLabelText("合計支出")).getByText("38,420円");
    expect(expenseValue).toHaveClass("weekly-summary-metric-value--large");
    expect(expenseValue.tagName).toBe("SPAN");
    expect(within(screen.getByLabelText("合計収入")).getByText("300,000円")).not.toHaveClass(
      "weekly-summary-metric-value--large",
    );
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("前週差が増加したときは警告色で表示する", () => {
    renderWithProviders(
      <SummaryMetricsPanel
        totalAmountYen={5_000}
        totalIncomeYen={0}
        previousDiff={1_000}
        averageRate={null}
      />,
    );

    const value = within(screen.getByLabelText("前週差")).getByText("+1,000円");
    expect(value).toHaveStyle({ color: designTokens.color.error.main });
  });

  it("前週差が減少したときは成功色で表示する", () => {
    renderWithProviders(
      <SummaryMetricsPanel
        totalAmountYen={5_000}
        totalIncomeYen={0}
        previousDiff={-1_000}
        averageRate={null}
      />,
    );

    const value = within(screen.getByLabelText("前週差")).getByText("−1,000円");
    expect(value).toHaveStyle({ color: designTokens.color.success.main });
  });

  it("比較できない指標は比較データなしと表示する", () => {
    renderWithProviders(
      <SummaryMetricsPanel
        totalAmountYen={0}
        totalIncomeYen={0}
        previousDiff={null}
        averageRate={null}
      />,
    );

    expect(screen.getAllByText("比較データなし")).toHaveLength(2);
    const previousDiffValue = within(screen.getByLabelText("前週差")).getByText("比較データなし");
    expect(previousDiffValue).toHaveStyle({ color: designTokens.color.text.primary });
  });

  it("読込中は指標の代わりにSkeletonを表示する", () => {
    renderWithProviders(
      <SummaryMetricsPanel
        isLoading
        totalAmountYen={0}
        totalIncomeYen={0}
        previousDiff={null}
        averageRate={null}
      />,
    );

    expect(screen.getByTestId("weekly-summary-metrics-loading")).toBeInTheDocument();
    expect(screen.queryByText("合計支出")).not.toBeInTheDocument();
  });
});
