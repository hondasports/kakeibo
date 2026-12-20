import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ExpenseSearchResult } from "../../../../lib/convex/expenseSearch/searchExpenses";
import { expectFocusVisibleOutline, findEmotionClassName } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { ExpenseSearchOverview } from "./ExpenseSearchOverview";

const baseResult: ExpenseSearchResult = {
  page: [],
  continueCursor: "v1.done",
  isDone: true,
  truncated: false,
  comparisonTruncated: false,
  matchedGroupCount: 1,
  totalCount: 2,
  expenseCount: 2,
  incomeCount: 0,
  totalExpenseYen: 1500,
  totalIncomeYen: 0,
  netAmountYen: -1500,
  byCategory: [
    {
      categoryId: "food",
      categoryName: "食費",
      categoryColor: "#f97316",
      totalAmountYen: 1500,
      count: 2,
    },
  ],
  trend: [
    {
      key: "2026-08-01",
      startDate: "2026-08-01",
      endDate: "2026-08-01",
      granularity: "day",
      totalExpenseYen: 1500,
      totalIncomeYen: 0,
      netAmountYen: -1500,
    },
  ],
  comparison: {
    currentStartDate: "2026-08-01",
    currentEndDate: "2026-08-31",
    previousStartDate: "2026-07-01",
    previousEndDate: "2026-07-31",
    current: {
      count: 2,
      expenseCount: 2,
      incomeCount: 0,
      totalExpenseYen: 1500,
      totalIncomeYen: 0,
      netAmountYen: -1500,
      byCategory: [],
    },
    previous: {
      count: 1,
      expenseCount: 1,
      incomeCount: 0,
      totalExpenseYen: 1000,
      totalIncomeYen: 0,
      netAmountYen: -1000,
      byCategory: [],
    },
    diffExpenseYen: 500,
    diffIncomeYen: 0,
    diffNetYen: -500,
    categoryChanges: [
      {
        categoryId: "food",
        categoryName: "食費",
        categoryColor: "#f97316",
        currentAmountYen: 1500,
        previousAmountYen: 1000,
        diffAmountYen: 500,
        diffRatePercent: 50,
      },
    ],
    hasPreviousData: true,
  },
};

function renderOverview(
  overrides: Partial<ExpenseSearchResult> = {},
  {
    onChartRangeSelect = vi.fn(),
    onCategorySelect = vi.fn(),
  }: {
    onChartRangeSelect?: (startDate: string, endDate: string) => void;
    onCategorySelect?: (categoryId: string) => void;
  } = {},
) {
  return renderWithProviders(
    <ExpenseSearchOverview
      displayResult={{ ...baseResult, ...overrides }}
      onCategorySelect={onCategorySelect}
      onChartRangeSelect={onChartRangeSelect}
      periodLabel="2026/8/1〜2026/8/31"
    />,
  );
}

describe("ExpenseSearchOverview", () => {
  it("初期状態では分析セクションを畳み、種別に応じた1行集計と開閉ボタンを表示する", () => {
    const cases: Array<{
      name: string;
      overrides: Partial<ExpenseSearchResult>;
      expectedText: string;
    }> = [
      {
        name: "支出のみ",
        overrides: {
          totalCount: 2,
          expenseCount: 2,
          incomeCount: 0,
          totalExpenseYen: 1500,
          totalIncomeYen: 0,
          truncated: false,
        },
        expectedText: "該当 2件・支出 1,500円",
      },
      {
        name: "収入のみ",
        overrides: {
          totalCount: 1,
          expenseCount: 0,
          incomeCount: 1,
          totalExpenseYen: 0,
          totalIncomeYen: 3000,
          truncated: false,
        },
        expectedText: "該当 1件・収入 3,000円",
      },
      {
        name: "支出・収入混在",
        overrides: {
          totalCount: 3,
          expenseCount: 2,
          incomeCount: 1,
          totalExpenseYen: 1500,
          totalIncomeYen: 3000,
          truncated: false,
        },
        expectedText: "該当 3件・支出 1,500円・収入 3,000円",
      },
      {
        name: "truncated時",
        overrides: {
          totalCount: 10000,
          expenseCount: 9999,
          incomeCount: 1,
          totalExpenseYen: 120000,
          totalIncomeYen: 3000,
          truncated: true,
        },
        expectedText: "該当 10000件・支出 120,000円・収入 3,000円（先頭の一部を集計）",
      },
      {
        name: "0件",
        overrides: {
          totalCount: 0,
          expenseCount: 0,
          incomeCount: 0,
          totalExpenseYen: 0,
          totalIncomeYen: 0,
          truncated: false,
        },
        expectedText: "該当 0件・支出 0円",
      },
    ];

    for (const testCase of cases) {
      const { unmount } = renderOverview(testCase.overrides);

      const summaryText = screen.getByText(testCase.expectedText);
      expect(summaryText, testCase.name).toBeInTheDocument();
      expect(
        findEmotionClassName(summaryText, "font-variant-numeric:\\s*tabular-nums"),
        testCase.name,
      ).toBeTruthy();

      const toggleButton = screen.getByRole("button", { name: "グラフを見る" });
      expect(toggleButton, testCase.name).toHaveAttribute("aria-expanded", "false");
      expect(toggleButton, testCase.name).toHaveAttribute(
        "aria-controls",
        "expense-search-analytics-content",
      );
      expectFocusVisibleOutline(toggleButton);

      expect(screen.queryByRole("region", { name: "結果の概要" }), testCase.name).toBeNull();
      expect(screen.queryByRole("region", { name: "期間推移" }), testCase.name).toBeNull();
      expect(screen.queryByRole("region", { name: "カテゴリ別支出" }), testCase.name).toBeNull();
      expect(screen.queryByRole("region", { name: "前期間との比較" }), testCase.name).toBeNull();

      unmount();
    }
  });

  it("グラフを開閉でき、展開中はaria-controls先に4セクションと選択操作を表示する", async () => {
    const user = userEvent.setup();
    const onChartRangeSelect = vi.fn();
    const onCategorySelect = vi.fn();

    renderOverview({}, { onChartRangeSelect, onCategorySelect });

    const openButton = screen.getByRole("button", { name: "グラフを見る" });
    const controlsId = openButton.getAttribute("aria-controls");
    expect(controlsId).toBe("expense-search-analytics-content");

    await user.click(openButton);

    const closeButton = screen.getByRole("button", { name: "グラフを閉じる" });
    expect(closeButton).toHaveAttribute("aria-expanded", "true");
    expect(closeButton).toHaveAttribute("aria-controls", controlsId);

    const content = document.getElementById(controlsId!);
    expect(content).not.toBeNull();
    expect(within(content!).getByRole("region", { name: "結果の概要" })).toBeInTheDocument();
    expect(within(content!).getByRole("region", { name: "期間推移" })).toBeInTheDocument();
    expect(within(content!).getByRole("region", { name: "カテゴリ別支出" })).toBeInTheDocument();
    expect(within(content!).getByRole("region", { name: "前期間との比較" })).toBeInTheDocument();

    await user.selectOptions(within(content!).getByLabelText("期間推移の期間選択"), "2026-08-01");
    expect(onChartRangeSelect).toHaveBeenCalledWith("2026-08-01", "2026-08-01");

    await user.click(within(content!).getByRole("button", { name: /カテゴリ「食費」で絞り込む/ }));
    expect(onCategorySelect).toHaveBeenCalledWith("food");

    await user.click(closeButton);

    expect(screen.getByRole("button", { name: "グラフを見る" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "結果の概要" })).toBeNull();
      expect(screen.queryByRole("region", { name: "期間推移" })).toBeNull();
      expect(screen.queryByRole("region", { name: "カテゴリ別支出" })).toBeNull();
      expect(screen.queryByRole("region", { name: "前期間との比較" })).toBeNull();
    });
  });

  it("再マウントすると閉じた状態で始まる", async () => {
    const user = userEvent.setup();
    const firstRender = renderOverview();

    await user.click(screen.getByRole("button", { name: "グラフを見る" }));
    expect(screen.getByRole("button", { name: "グラフを閉じる" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    firstRender.unmount();

    renderOverview();

    expect(screen.getByRole("button", { name: "グラフを見る" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByRole("region", { name: "結果の概要" })).toBeNull();
    expect(screen.queryByRole("region", { name: "前期間との比較" })).toBeNull();
  });
});
