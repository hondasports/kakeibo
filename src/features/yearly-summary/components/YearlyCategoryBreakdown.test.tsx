import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { findEmotionClassName } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { YearlyCategoryBreakdown } from "./YearlyCategoryBreakdown";

const categories = [
  {
    categoryColor: "#8B5E3C",
    categoryId: "food",
    categoryName: "食費",
    count: 2,
    totalAmountYen: 1200,
  },
  {
    categoryColor: "#A6B28B",
    categoryId: "daily",
    categoryName: "日用品",
    count: 1,
    totalAmountYen: 600,
  },
];

describe("YearlyCategoryBreakdown", () => {
  it("年間のカテゴリ別支出をlistと割合バーで表示する", () => {
    renderWithProviders(
      <YearlyCategoryBreakdown
        byCategory={categories}
        count={3}
        emptyMessage="この年の支出はまだありません"
        isLoading={false}
        showPercentage
        title="年間の支出カテゴリ"
        totalAmountYen={1800}
      />,
    );

    expect(screen.getByRole("heading", { name: "年間の支出カテゴリ" })).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "年間の支出カテゴリの内訳" });
    expect(list).toHaveAttribute("role", "list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("食費")).toBeInTheDocument();
    expect(screen.getByText(/1,200円/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "食費の割合" })).toHaveAttribute(
      "aria-valuenow",
      "67",
    );
  });

  it("金額を等幅数字で表示し、Paperで囲わない", () => {
    const { container } = renderWithProviders(
      <YearlyCategoryBreakdown
        byCategory={categories}
        count={3}
        emptyMessage="この年の支出はまだありません"
        isLoading={false}
        showPercentage
        title="年間の支出カテゴリ"
        totalAmountYen={1800}
      />,
    );

    expect(
      findEmotionClassName(screen.getByText(/1,200円/), "font-variant-numeric:\\s*tabular-nums"),
    ).toBeTruthy();
    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    expect(container.querySelector(".paper-panel")).toBeNull();
  });

  it("支出がないときは空状態を表示する", () => {
    renderWithProviders(
      <YearlyCategoryBreakdown
        byCategory={[]}
        count={0}
        emptyMessage="この年の支出はまだありません"
        isLoading={false}
        showPercentage
        title="年間の支出カテゴリ"
        totalAmountYen={0}
      />,
    );

    expect(screen.getByText("この年の支出はまだありません")).toBeInTheDocument();
  });

  it("読み込み中はスケルトンを表示する", () => {
    const { container } = renderWithProviders(
      <YearlyCategoryBreakdown
        byCategory={[]}
        count={0}
        emptyMessage="この年の支出はまだありません"
        isLoading
        showPercentage
        title="年間の支出カテゴリ"
        totalAmountYen={0}
      />,
    );

    expect(container.querySelectorAll(".MuiSkeleton-root")).toHaveLength(3);
  });
});
