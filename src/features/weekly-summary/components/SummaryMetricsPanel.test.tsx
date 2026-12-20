import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { designTokens } from "../../../designTokens";
import {
  atRuleBlockBodies,
  declarationsOf,
  readCssSource,
  stripAtRuleBlocks,
} from "../../../test/cssSource";
import { renderWithProviders } from "../../../test/render";
import { SummaryMetricsPanel } from "./SummaryMetricsPanel";

describe("SummaryMetricsPanel", () => {
  it("合計支出・合計収入・前週差を表示し、直前2週平均との増減率を表示しない", () => {
    renderWithProviders(
      <SummaryMetricsPanel
        totalAmountYen={38_420}
        totalIncomeYen={300_000}
        previousDiff={-3_340}
      />,
    );

    expect(screen.getByText("合計支出")).toBeInTheDocument();
    expect(screen.getByText("合計収入")).toBeInTheDocument();
    expect(screen.getByText("38,420円")).toBeInTheDocument();
    expect(screen.getByText("300,000円")).toBeInTheDocument();
    expect(screen.getByText("−3,340円")).toBeInTheDocument();
    expect(screen.getByLabelText("前週差")).toHaveTextContent("−3,340円");
    expect(screen.queryByText("直前2週平均との増減率")).not.toBeInTheDocument();
  });

  it("合計支出だけを大きな値として示し、指標値を見出しにしない", () => {
    renderWithProviders(
      <SummaryMetricsPanel
        totalAmountYen={38_420}
        totalIncomeYen={300_000}
        previousDiff={-3_340}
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
      <SummaryMetricsPanel totalAmountYen={5_000} totalIncomeYen={0} previousDiff={1_000} />,
    );

    const value = within(screen.getByLabelText("前週差")).getByText("+1,000円");
    expect(value).toHaveStyle({ color: designTokens.color.error.main });
  });

  it("前週差が減少したときは成功色で表示する", () => {
    renderWithProviders(
      <SummaryMetricsPanel totalAmountYen={5_000} totalIncomeYen={0} previousDiff={-1_000} />,
    );

    const value = within(screen.getByLabelText("前週差")).getByText("−1,000円");
    expect(value).toHaveStyle({ color: designTokens.color.success.main });
  });

  it("比較できない指標は比較データなしと表示する", () => {
    renderWithProviders(
      <SummaryMetricsPanel totalAmountYen={0} totalIncomeYen={0} previousDiff={null} />,
    );

    expect(screen.getAllByText("比較データなし")).toHaveLength(1);
    const previousDiffValue = within(screen.getByLabelText("前週差")).getByText("比較データなし");
    expect(previousDiffValue).toHaveStyle({ color: designTokens.color.text.primary });
  });

  it("読込中は指標の代わりにSkeletonを表示する", () => {
    renderWithProviders(
      <SummaryMetricsPanel isLoading totalAmountYen={0} totalIncomeYen={0} previousDiff={null} />,
    );

    const loadingPanel = screen.getByTestId("weekly-summary-metrics-loading");
    expect(loadingPanel).toBeInTheDocument();
    expect(loadingPanel.querySelector(".weekly-summary-metrics-grid")).toHaveClass(
      "weekly-summary-metrics-grid--loading",
    );
    expect(loadingPanel.querySelectorAll(".MuiSkeleton-root")).toHaveLength(2);
    expect(screen.queryByText("合計支出")).not.toBeInTheDocument();
  });

  it("通常表示では読込中クラスを付与しない", () => {
    renderWithProviders(
      <SummaryMetricsPanel
        totalAmountYen={38_420}
        totalIncomeYen={300_000}
        previousDiff={-3_340}
      />,
    );

    const panel = screen.getByTestId("weekly-summary-metrics");
    expect(panel.querySelector(".weekly-summary-metrics-grid")).not.toHaveClass(
      "weekly-summary-metrics-grid--loading",
    );
  });

  it("読込中グリッドにだけ gap を持ち、SP幅で左右の指標セルの padding をそろえる", () => {
    const css = readCssSource("src/App.css");
    const topLevelCss = stripAtRuleBlocks(css);
    const mobileCss = atRuleBlockBodies(css, "@media not all and (min-width: 900px)").join("\n");

    expect(declarationsOf(topLevelCss, ".weekly-summary-metrics-grid--loading")).toMatch(
      /gap:\s*var\(--space-md\)/,
    );
    expect(declarationsOf(topLevelCss, ".weekly-summary-metrics-grid")).not.toMatch(/\bgap\s*:/);
    expect(declarationsOf(mobileCss, ".weekly-summary-metric")).toMatch(
      /padding:\s*0 var\(--space-xs\)/,
    );
    expect(declarationsOf(mobileCss, ".weekly-summary-metric-stack")).toMatch(
      /padding:\s*0 var\(--space-xs\)/,
    );
  });
});
