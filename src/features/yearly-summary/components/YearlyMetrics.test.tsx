import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  collectDocumentCssText,
  findEmotionClassName,
  mediaMinWidthRule,
} from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { YearlyMetrics } from "./YearlyMetrics";

describe("YearlyMetrics", () => {
  it("年間の支出・収入・収支を表示する", () => {
    renderWithProviders(
      <YearlyMetrics
        isLoading={false}
        netAmountYen={177000}
        totalAmountYen={3000}
        totalIncomeYen={180000}
      />,
    );

    expect(screen.getByRole("heading", { name: "年間の収支" })).toBeInTheDocument();
    expect(screen.getByLabelText("支出")).toHaveTextContent("3,000円");
    expect(screen.getByLabelText("収入")).toHaveTextContent("180,000円");
    expect(screen.getByLabelText("収支")).toHaveTextContent("+177,000円");
  });

  it("支出を他の指標より大きな文字で示し、金額は等幅数字にする", () => {
    renderWithProviders(
      <YearlyMetrics
        isLoading={false}
        netAmountYen={177000}
        totalAmountYen={3000}
        totalIncomeYen={180000}
      />,
    );

    const expenseValue = screen.getByText("3,000円");
    const incomeValue = screen.getByText("180,000円");
    expect(
      findEmotionClassName(expenseValue, "font-variant-numeric:\\s*tabular-nums"),
    ).toBeTruthy();
    expect(findEmotionClassName(incomeValue, "font-variant-numeric:\\s*tabular-nums")).toBeTruthy();

    const expenseClassName = findEmotionClassName(expenseValue, "font-size");
    const incomeClassName = findEmotionClassName(incomeValue, "font-size");
    expect(expenseClassName).toBeTruthy();
    expect(incomeClassName).toBeTruthy();
    const css = collectDocumentCssText();
    expect(css).toMatch(mediaMinWidthRule(expenseClassName!, "900px", "font-size:\\s*1\\.75rem"));
    expect(css).not.toMatch(
      mediaMinWidthRule(incomeClassName!, "900px", "font-size:\\s*1\\.75rem"),
    );
  });

  it("Paperや影で囲わない", () => {
    const { container } = renderWithProviders(
      <YearlyMetrics
        isLoading={false}
        netAmountYen={177000}
        totalAmountYen={3000}
        totalIncomeYen={180000}
      />,
    );

    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    expect(container.querySelector(".paper-panel")).toBeNull();
  });

  it("読み込み中は3つのスケルトンを表示する", () => {
    const { container } = renderWithProviders(
      <YearlyMetrics isLoading netAmountYen={0} totalAmountYen={0} totalIncomeYen={0} />,
    );

    expect(container.querySelectorAll('[data-testid="yearly-metric-skeleton"]')).toHaveLength(3);
    expect(screen.queryByText("0円")).not.toBeInTheDocument();
  });
});
