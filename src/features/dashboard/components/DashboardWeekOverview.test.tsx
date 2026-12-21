import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { designTokens } from "../../../designTokens";
import { renderWithProviders } from "../../../test/render";
import { DashboardWeekOverview } from "./DashboardWeekOverview";

function hexToRgb(hex: string): string {
  const normalized = hex.replace("#", "");
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgb(${r}, ${g}, ${b})`;
}

const defaultProps = {
  hasAnyRecord: true,
  isCurrentWeek: true,
  latestRecordDate: "2026-06-10",
  today: "2026-06-17",
};

describe("DashboardWeekOverview", () => {
  it("読み込み中はテキスト用のSkeletonを表示する", () => {
    renderWithProviders(
      <DashboardWeekOverview
        {...defaultProps}
        count={0}
        currentTotalAmountYen={0}
        isLoading
        prevWeekTotalAmountYen={null}
      />,
    );

    const skeleton = screen.getByTestId("dashboard-week-overview-loading");
    expect(skeleton).toBeInTheDocument();
    expect(skeleton).toHaveClass("MuiSkeleton-text");
    expect(screen.queryByTestId("dashboard-week-overview")).not.toBeInTheDocument();
  });

  it("概況の1行を補助の文字色で表示し、Paperや警告色・アイコンを使わない", () => {
    renderWithProviders(
      <DashboardWeekOverview
        {...defaultProps}
        count={2}
        currentTotalAmountYen={6800}
        prevWeekTotalAmountYen={10000}
      />,
    );

    const overview = screen.getByTestId("dashboard-week-overview");
    expect(overview).toHaveTextContent("先週より 3,200円 少なめ");
    expect(overview).toHaveStyle({
      color: hexToRgb(designTokens.color.text.secondary),
      fontVariantNumeric: "tabular-nums",
    });
    expect(overview).not.toHaveStyle({ color: hexToRgb(designTokens.color.error.main) });
    expect(overview).not.toHaveStyle({ color: hexToRgb(designTokens.color.warning.main) });
    expect(overview).not.toHaveStyle({ color: hexToRgb(designTokens.color.success.main) });
    expect(overview.closest(".MuiPaper-root")).toBeNull();
    expect(overview.querySelector(".MuiPaper-root")).toBeNull();
    expect(overview.querySelector("svg")).toBeNull();
  });

  it("先週より多いときも警告色に変えず補助の文字色で表示する", () => {
    renderWithProviders(
      <DashboardWeekOverview
        {...defaultProps}
        count={3}
        currentTotalAmountYen={12500}
        prevWeekTotalAmountYen={10000}
      />,
    );

    const overview = screen.getByTestId("dashboard-week-overview");
    expect(overview).toHaveTextContent("先週より 2,500円 多め");
    expect(overview).toHaveStyle({
      color: hexToRgb(designTokens.color.text.secondary),
    });
  });

  it("記録のない週は静かな1行を補助の文字色で表示する", () => {
    renderWithProviders(
      <DashboardWeekOverview
        count={0}
        currentTotalAmountYen={0}
        hasAnyRecord={false}
        isCurrentWeek={true}
        latestRecordDate={null}
        prevWeekTotalAmountYen={null}
        today="2026-06-17"
      />,
    );

    const overview = screen.getByTestId("dashboard-week-overview");
    expect(overview).toHaveTextContent("今週はまだ記録がありません。1件から書けます");
    expect(overview).toHaveStyle({ color: hexToRgb(designTokens.color.text.secondary) });
    expect(overview.querySelector("svg")).toBeNull();
  });
});
