import { useState, type ReactElement } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { designTokens } from "../../../designTokens";
import { findEmotionClassName } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { WeeklySummaryPanel } from "./WeeklySummaryPanel";
import type { WeeklySummaryPanelProps } from "../types/types";
import { buildWeeklyExpenseChartData } from "../utils/weeklyExpenseChartData";

/**
 * 本番の SummaryPage.tsx が常に渡す props（選択・一括操作・行の操作・推移の取得状態）。
 * 各テストは確かめたい値だけを後ろに書いて上書きする。
 */
function productionPanelProps(): Partial<WeeklySummaryPanelProps> {
  return {
    totalIncomeYen: 0,
    incomeCount: 0,
    incomes: [],
    isLoading: false,
    fourWeeksStatus: "success",
    onTrendRetry: vi.fn(),
    onCopyReceipt: vi.fn(),
    onDeleteReceipt: vi.fn(),
    onEditReceipt: vi.fn(),
    isSelected: () => false,
    limitMessage: "",
    previewCategory: null,
    saving: false,
    selectedCount: 0,
    selectionEnabled: true,
    onBulkChangeCategory: vi.fn(),
    onBulkDelete: vi.fn(),
    onClearSelection: vi.fn(),
    onDeselectVisible: vi.fn(),
    onSelectVisible: vi.fn(),
    onToggleSelection: vi.fn(),
  };
}

function singleExpenseProps({ amountYen, date }: { amountYen: number; date: string }) {
  return {
    count: 1,
    totalAmountYen: amountYen,
    byCategory: [
      {
        categoryId: "cat-food",
        categoryName: "食費",
        categoryColor: "#AAB7C4",
        totalAmountYen: amountYen,
        count: 1,
      },
    ],
    receipts: [
      {
        _id: `entry-${date}-${amountYen}`,
        date,
        type: "expense" as const,
        shopName: "スーパー北浜",
        amountYen,
        categoryId: "cat-food",
        categoryName: "食費",
        categoryColor: "#AAB7C4",
        recordType: "expenseEntry" as const,
      },
    ],
  };
}

function singleIncomeProps({ amountYen, date }: { amountYen: number; date: string }) {
  return {
    count: 0,
    totalAmountYen: 0,
    totalIncomeYen: amountYen,
    incomeCount: 1,
    incomes: [
      {
        _id: `income-${date}-${amountYen}`,
        date,
        type: "income" as const,
        bankName: "三菱UFJ銀行",
        amountYen,
        recordType: "expenseEntry" as const,
      },
    ],
  };
}

function renderPanelWithRouter(ui: ReactElement) {
  return renderWithProviders(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("WeeklySummaryPanel", () => {
  it("記録が0件の週では帯と空状態の1行だけを表示し、記録のある週と入力へ戻れる", () => {
    renderPanelWithRouter(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        count={0}
        currentWeekStartDate="2024-01-08"
        totalAmountYen={0}
        byCategory={[]}
        latestRecordWeekStartDate="2024-01-01"
        prevWeekTotalAmountYen={null}
        receipts={[]}
        weekStartDate="2023-12-18"
        weeklyExpenseTrend={null}
      />,
    );

    const band = screen.getByRole("list", { name: "今週の記録" });
    const notice = screen.getByTestId("weekly-empty-record-notice");
    expect(band).toBeVisible();
    expect(notice).toHaveTextContent("この週は記録がありません");
    expect(band.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("link", { name: "最後に記録した週を見る" })).toHaveAttribute(
      "href",
      "/weeks/2024-01-01",
    );
    expect(screen.getByRole("link", { name: "今週の1件を書く" })).toHaveAttribute(
      "href",
      "/weeks/current/input",
    );
    expect(screen.queryByLabelText("合計支出")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "週別支出推移" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("weekly-category-breakdown")).not.toBeInTheDocument();
    expect(screen.queryByText("まだ支出がありません")).not.toBeInTheDocument();
    expect(screen.queryByText("まだ収入がありません")).not.toBeInTheDocument();
  });

  it("今週が0件なら空状態には入力リンクだけを表示する", () => {
    renderPanelWithRouter(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        count={0}
        currentWeekStartDate="2024-01-08"
        totalAmountYen={0}
        byCategory={[]}
        latestRecordWeekStartDate="2024-01-01"
        prevWeekTotalAmountYen={null}
        receipts={[]}
        weekStartDate="2024-01-08"
        weeklyExpenseTrend={null}
      />,
    );

    expect(screen.getByTestId("weekly-empty-record-notice")).toHaveTextContent(
      "この週は記録がありません",
    );
    expect(screen.queryByRole("link", { name: "最後に記録した週を見る" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今週の1件を書く" })).toHaveAttribute(
      "href",
      "/weeks/current/input",
    );
  });

  it("一度も記録がない週では最後に記録した週へのリンクを表示しない", () => {
    renderPanelWithRouter(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        count={0}
        currentWeekStartDate="2024-01-08"
        totalAmountYen={0}
        byCategory={[]}
        latestRecordWeekStartDate={null}
        prevWeekTotalAmountYen={null}
        receipts={[]}
        weekStartDate="2023-12-18"
        weeklyExpenseTrend={null}
      />,
    );

    expect(screen.queryByRole("link", { name: "最後に記録した週を見る" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今週の1件を書く" })).toBeInTheDocument();
  });

  it("最後に記録した日を取得中は空状態の1行をSkeletonで表示する", () => {
    renderPanelWithRouter(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        count={0}
        currentWeekStartDate="2024-01-08"
        isLatestRecordLoading
        totalAmountYen={0}
        byCategory={[]}
        latestRecordWeekStartDate={null}
        prevWeekTotalAmountYen={null}
        receipts={[]}
        weekStartDate="2023-12-18"
        weeklyExpenseTrend={null}
      />,
    );

    expect(screen.getByTestId("weekly-empty-record-notice-loading")).toBeInTheDocument();
    expect(screen.queryByText("この週は記録がありません")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "今週の1件を書く" })).not.toBeInTheDocument();
  });

  it("収入だけがある週は記録ありとして空状態に畳まない", () => {
    renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        {...singleIncomeProps({ amountYen: 300000, date: "2026-05-18" })}
        byCategory={[]}
        prevWeekTotalAmountYen={null}
        receipts={[]}
        weekStartDate="2026-05-18"
        weeklyExpenseTrend={null}
      />,
    );

    expect(screen.queryByTestId("weekly-empty-record-notice")).not.toBeInTheDocument();
    expect(screen.getByLabelText("合計収入")).toHaveTextContent("300,000円");
    expect(screen.getByText("収入一覧（1件）")).toBeInTheDocument();
  });

  it("カテゴリ別と支出・収入一覧を枠なしのflat surfaceで表示する", () => {
    const { container } = renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        {...singleExpenseProps({ amountYen: 1000, date: "2024-01-08" })}
        prevWeekTotalAmountYen={null}
        weekStartDate="2024-01-08"
        weeklyExpenseTrend={null}
      />,
    );

    const categoryPanel = screen.getByTestId("weekly-category-breakdown");
    expect(categoryPanel.tagName).toBe("SECTION");
    expect(categoryPanel).not.toHaveClass("paper-panel");
    expect(categoryPanel).not.toHaveClass("MuiPaper-root");
    expect(
      findEmotionClassName(
        categoryPanel,
        "border-top:\\s*1px solid var\\(--color-border-subtle\\)",
      ),
    ).toBeTruthy();

    for (const className of ["weekly-receipt-panel", "weekly-income-panel"]) {
      const panel = container.querySelector(`.${className}`);
      expect(panel).not.toBeNull();
      expect(panel).not.toHaveClass("paper-panel");
      expect(panel).not.toHaveClass("MuiPaper-root");
      expect(
        findEmotionClassName(panel!, "border-top:\\s*1px solid var\\(--color-border-subtle\\)"),
      ).toBeTruthy();
    }
  });

  it("読み込み中は帯の日付枠を出し、カテゴリ別をスケルトンで表示する", () => {
    renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        count={0}
        totalAmountYen={0}
        byCategory={[]}
        isLoading
        prevWeekTotalAmountYen={null}
        receipts={[]}
        weekStartDate="2024-01-08"
        weeklyExpenseTrend={null}
      />,
    );

    const band = screen.getByRole("list", { name: "今週の記録を読み込み中" });
    expect(within(band).getAllByRole("listitem")).toHaveLength(7);
    expect(band).toHaveTextContent("1/8");
    expect(band).not.toHaveTextContent("—");
    expect(within(band).queryByRole("button")).not.toBeInTheDocument();

    const categoryPanel = screen.getByTestId("weekly-category-breakdown");
    expect(categoryPanel.querySelectorAll(".MuiSkeleton-root")).toHaveLength(3);
    expect(within(categoryPanel).queryByText("まだ支出がありません")).not.toBeInTheDocument();
  });

  it("週別推移の前週が0円なら前週差を比較データなしで表示する", () => {
    const weeklyExpenseTrend = buildWeeklyExpenseChartData({
      currentWeekStartDate: "2026-06-15",
      targetWeekStartDate: "2026-06-15",
      weeks: [
        { weekStartDate: "2026-05-25", totalAmountYen: 8_000, byCategory: [] },
        { weekStartDate: "2026-06-01", totalAmountYen: 4_000, byCategory: [] },
        { weekStartDate: "2026-06-08", totalAmountYen: 0, byCategory: [] },
        { weekStartDate: "2026-06-15", totalAmountYen: 5_000, byCategory: [] },
      ],
    });

    renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        {...singleExpenseProps({ amountYen: 5000, date: "2026-06-15" })}
        prevWeekTotalAmountYen={null}
        weekStartDate="2026-06-15"
        weeklyExpenseTrend={weeklyExpenseTrend}
      />,
    );

    const previousDiffMetric = screen.getByLabelText("前週差");
    expect(previousDiffMetric).toHaveTextContent("比較データなし");
    expect(previousDiffMetric).not.toHaveTextContent("+5,000円");
    expect(within(previousDiffMetric).getByText("比較データなし")).toHaveStyle({
      color: designTokens.color.text.primary,
    });
  });

  it("週別推移がなく前週合計が0円でも前週差を比較データなしで表示する", () => {
    renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        {...singleExpenseProps({ amountYen: 5000, date: "2026-06-15" })}
        prevWeekTotalAmountYen={0}
        weekStartDate="2026-06-15"
        weeklyExpenseTrend={null}
      />,
    );

    const previousDiffMetric = screen.getByLabelText("前週差");
    expect(previousDiffMetric).toHaveTextContent("比較データなし");
    expect(previousDiffMetric).not.toHaveTextContent("+5,000円");
  });

  it("複数レシートの合計、カテゴリ別、前週差、支出一覧を表示する", async () => {
    // Given: カテゴリ別に集計済みのレシートがある
    renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        count={2}
        totalAmountYen={6280}
        byCategory={[
          {
            categoryId: "cat-food",
            categoryName: "食費",
            categoryColor: "#AAB7C4",
            totalAmountYen: 4280,
            count: 1,
          },
          {
            categoryId: "cat-daily",
            categoryName: "日用品",
            categoryColor: "#A6B28B",
            totalAmountYen: 2000,
            count: 1,
          },
        ]}
        prevWeekTotalAmountYen={7000}
        receipts={[
          {
            _id: "receipt-1",
            date: "2026-05-18",
            shopName: "スーパー北浜",
            itemName: "食料品",
            amountYen: 4280,
            categoryId: "cat-food",
            categoryName: "食費",
            categoryColor: "#AAB7C4",
            recordType: "receipt",
          },
          {
            _id: "receipt-2",
            date: "2026-05-19",
            shopName: "ドラッグストア南",
            itemName: "洗剤",
            amountYen: 2000,
            categoryId: "cat-daily",
            categoryName: "日用品",
            categoryColor: "#A6B28B",
            recordType: "receipt",
          },
        ]}
        weekStartDate="2026-05-13"
        weeklyExpenseTrend={null}
      />,
    );

    // When: 週次サマリーを確認する
    // Then: 合計・カテゴリ別・支出一覧が表示され、予算情報は表示されない
    // 合計支出ラベルとアニメーションコンテナの存在を確認
    expect(screen.getByText("合計支出")).toBeInTheDocument();
    expect(screen.getAllByText("6,280円").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/10,000円 中 63% 消化/)).not.toBeInTheDocument();
    expect(screen.queryByText(/中 63% 消化/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("予算消化率")).not.toBeInTheDocument();
    expect(screen.getByText("−720円")).toBeInTheDocument();
    expect(screen.queryByText("直前2週平均との増減率")).not.toBeInTheDocument();
    expect(screen.queryByText("比較データなし")).not.toBeInTheDocument();

    const categoryBreakdown = screen.getByTestId("weekly-category-breakdown");
    const categoryList = within(categoryBreakdown).getByRole("list", { name: "カテゴリ別の内訳" });
    const categoryItems = within(categoryList).getAllByRole("listitem");
    expect(categoryItems).toHaveLength(2);
    expect(categoryItems[0]).toHaveTextContent("食費");
    expect(categoryItems[0]).toHaveTextContent("1件");
    expect(categoryItems[0]).toHaveTextContent("4,280円 (68%)");
    expect(categoryItems[1]).toHaveTextContent("日用品");
    expect(categoryItems[1]).toHaveTextContent("1件");
    expect(categoryItems[1]).toHaveTextContent("2,000円 (32%)");
    expect(within(categoryBreakdown).queryByRole("table")).not.toBeInTheDocument();
    expect(within(categoryBreakdown).queryByText("合計")).not.toBeInTheDocument();

    expect(screen.getByText("スーパー北浜")).toBeInTheDocument();
    expect(screen.getByText("ドラッグストア南")).toBeInTheDocument();
    expect(screen.getAllByText("食費")).toHaveLength(2);
    expect(screen.getAllByText("日用品")).toHaveLength(2);
  });

  it("折りたたまれている日の支出へ移るときは一覧を展開してフォーカスする", async () => {
    const user = userEvent.setup();
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const receipts = Array.from({ length: 6 }, (_, index) => {
      const day = 15 + index;
      return {
        _id: `entry-${day}`,
        date: `2026-06-${day}`,
        shopName: `店舗${day}`,
        amountYen: 1000 + index,
        categoryId: "food",
        categoryName: "食費",
        categoryColor: "#AAB7C4",
        recordType: "expenseEntry" as const,
      };
    });

    try {
      renderWithProviders(
        <WeeklySummaryPanel
          {...productionPanelProps()}
          count={receipts.length}
          totalAmountYen={receipts.reduce((sum, receipt) => sum + receipt.amountYen, 0)}
          byCategory={[]}
          prevWeekTotalAmountYen={null}
          receipts={receipts}
          weekStartDate="2026-06-15"
          weeklyExpenseTrend={null}
        />,
      );

      expect(screen.getAllByTestId("receipt-row")).toHaveLength(5);
      await user.click(
        screen.getByRole("button", { name: "6月15日（月）の支出1件、合計1,000円へ移動" }),
      );

      const targetRow = screen
        .getAllByTestId("receipt-row")
        .find((row) => row.textContent?.includes("店舗15"));
      expect(screen.getAllByTestId("receipt-row")).toHaveLength(6);
      expect(targetRow).toBeDefined();
      await waitFor(() => expect(targetRow).toHaveFocus());
    } finally {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("複数明細のレシートへ移るときはグループ見出し行へフォーカスする", async () => {
    const user = userEvent.setup();
    const receipts = [
      {
        _id: "entry-detail-1",
        date: "2026-06-15",
        amountYen: 1000,
        categoryId: "food",
        categoryName: "食費",
        categoryColor: "#AAB7C4",
        itemName: "牛乳",
        receiptGroupId: "receipt-group-1",
        receiptShopName: "スーパー北浜",
        receiptTotalAmountYen: 3000,
        recordType: "expenseEntry" as const,
      },
      {
        _id: "entry-detail-2",
        date: "2026-06-15",
        amountYen: 2000,
        categoryId: "food",
        categoryName: "食費",
        categoryColor: "#AAB7C4",
        itemName: "パン",
        receiptGroupId: "receipt-group-1",
        receiptShopName: "スーパー北浜",
        receiptTotalAmountYen: 3000,
        recordType: "expenseEntry" as const,
      },
    ];

    const { container } = renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        count={2}
        totalAmountYen={3000}
        byCategory={[]}
        prevWeekTotalAmountYen={null}
        receipts={receipts}
        weekStartDate="2026-06-15"
        weeklyExpenseTrend={null}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "6月15日（月）の支出2件、合計3,000円へ移動" }),
    );

    const groupHeader = container.querySelector(".receipt-group-header");
    expect(groupHeader).not.toBeNull();
    await waitFor(() => expect(groupHeader).toHaveFocus());
    expect(groupHeader).toHaveClass("receipt-row--focus-target");
  });

  it("同じレシートの明細が別日でも後ろの明細の日からグループ見出しへ移る", async () => {
    const user = userEvent.setup();
    const receipts = [
      {
        _id: "entry-detail-1",
        date: "2026-06-15",
        amountYen: 1000,
        categoryId: "food",
        categoryName: "食費",
        categoryColor: "#AAB7C4",
        itemName: "牛乳",
        receiptGroupId: "receipt-group-1",
        receiptShopName: "スーパー北浜",
        receiptTotalAmountYen: 3000,
        recordType: "expenseEntry" as const,
      },
      {
        _id: "entry-detail-2",
        date: "2026-06-16",
        amountYen: 2000,
        categoryId: "food",
        categoryName: "食費",
        categoryColor: "#AAB7C4",
        itemName: "パン",
        receiptGroupId: "receipt-group-1",
        receiptShopName: "スーパー北浜",
        receiptTotalAmountYen: 3000,
        recordType: "expenseEntry" as const,
      },
    ];

    const { container } = renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        count={2}
        totalAmountYen={3000}
        byCategory={[]}
        prevWeekTotalAmountYen={null}
        receipts={receipts}
        weekStartDate="2026-06-15"
        weeklyExpenseTrend={null}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "6月16日（火）の支出1件、合計2,000円へ移動" }),
    );

    const groupHeader = container.querySelector(".receipt-group-header");
    expect(groupHeader).not.toBeNull();
    await waitFor(() => expect(groupHeader).toHaveFocus());
    expect(groupHeader).toHaveClass("receipt-row--focus-target");
  });

  it("週次サマリー内のMUI操作で既定の波紋を出さない", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        count={1}
        totalAmountYen={1000}
        byCategory={[]}
        prevWeekTotalAmountYen={null}
        receipts={[
          {
            _id: "entry-ripple-1",
            date: "2026-06-15",
            amountYen: 1000,
            categoryId: "food",
            categoryName: "食費",
            categoryColor: "#AAB7C4",
            shopName: "スーパー北浜",
            recordType: "expenseEntry",
          },
        ]}
        weekStartDate="2026-06-15"
        weeklyExpenseTrend={null}
        onEditReceipt={vi.fn()}
      />,
    );

    const editButton = screen.getByRole("button", { name: "スーパー北浜（6/15）を編集" });
    await user.click(editButton);

    expect(editButton.querySelector(".MuiTouchRipple-root")).toBeNull();
  });

  it("週を移動して戻っても以前のジャンプで自動フォーカスしない", async () => {
    const user = userEvent.setup();
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const receipt = {
      _id: "entry-jump-1",
      date: "2026-06-15",
      amountYen: 1000,
      categoryId: "food",
      categoryName: "食費",
      categoryColor: "#AAB7C4",
      receiptShopName: "スーパー北浜",
      recordType: "expenseEntry" as const,
    };
    function WeekMoveHarness() {
      const [weekStartDate, setWeekStartDate] = useState("2026-06-15");
      const receipts = weekStartDate === "2026-06-15" ? [receipt] : [];
      return (
        <>
          <button
            onClick={() =>
              setWeekStartDate(weekStartDate === "2026-06-15" ? "2026-06-22" : "2026-06-15")
            }
            type="button"
          >
            {weekStartDate === "2026-06-15" ? "次の週へ" : "前の週へ戻る"}
          </button>
          <WeeklySummaryPanel
            {...productionPanelProps()}
            count={receipts.length}
            totalAmountYen={receipts.reduce((sum, item) => sum + item.amountYen, 0)}
            byCategory={[]}
            prevWeekTotalAmountYen={null}
            receipts={receipts}
            weekStartDate={weekStartDate}
            weeklyExpenseTrend={null}
          />
        </>
      );
    }

    try {
      renderPanelWithRouter(<WeekMoveHarness />);
      await user.click(
        screen.getByRole("button", { name: "6月15日（月）の支出1件、合計1,000円へ移動" }),
      );
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));

      await user.click(screen.getByRole("button", { name: "次の週へ" }));
      await user.click(screen.getByRole("button", { name: "前の週へ戻る" }));

      expect(screen.getAllByTestId("receipt-row")).toHaveLength(1);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("weeklyExpenseTrendがデータを含むときグラフが表示される", () => {
    const weeklyExpenseTrend = buildWeeklyExpenseChartData({
      currentWeekStartDate: "2024-01-08",
      targetWeekStartDate: "2024-01-08",
      weeks: [
        { weekStartDate: "2023-12-25", totalAmountYen: 1_000, byCategory: [] },
        { weekStartDate: "2024-01-01", totalAmountYen: 2_000, byCategory: [] },
        { weekStartDate: "2024-01-08", totalAmountYen: 3_000, byCategory: [] },
      ],
    });
    renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        {...singleExpenseProps({ amountYen: 3000, date: "2024-01-08" })}
        prevWeekTotalAmountYen={null}
        weekStartDate="2024-01-08"
        weeklyExpenseTrend={weeklyExpenseTrend}
      />,
    );

    // When: 週次サマリーを確認する
    // Then: 週別支出推移グラフが表示される
    expect(screen.getByRole("img", { name: "週別支出推移グラフ" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "週別支出推移" })).toBeInTheDocument();
  });

  it("weeklyExpenseTrendが空のときプレースホルダーが表示される", () => {
    renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        {...singleIncomeProps({ amountYen: 300000, date: "2024-01-08" })}
        byCategory={[]}
        prevWeekTotalAmountYen={null}
        receipts={[]}
        weekStartDate="2024-01-08"
        weeklyExpenseTrend={buildWeeklyExpenseChartData({
          currentWeekStartDate: "2024-01-08",
          targetWeekStartDate: "2024-01-08",
          weeks: [
            { weekStartDate: "2023-12-25", totalAmountYen: 0, byCategory: [] },
            { weekStartDate: "2024-01-01", totalAmountYen: 0, byCategory: [] },
            { weekStartDate: "2024-01-08", totalAmountYen: 0, byCategory: [] },
          ],
        })}
      />,
    );

    expect(screen.getByText("週別の支出データがあると表示されます")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "週別支出推移グラフ" })).not.toBeInTheDocument();
  });

  it("weeklyExpenseTrendがnullのときグラフセクションを表示しない", () => {
    renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        {...singleExpenseProps({ amountYen: 1000, date: "2024-01-08" })}
        prevWeekTotalAmountYen={null}
        weekStartDate="2024-01-08"
        weeklyExpenseTrend={null}
      />,
    );

    expect(screen.queryByRole("heading", { name: "週別支出推移" })).not.toBeInTheDocument();
  });

  it("4週分の推移を取得中はSkeletonつきでグラフセクションを表示する", () => {
    renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        {...singleExpenseProps({ amountYen: 1000, date: "2024-01-08" })}
        prevWeekTotalAmountYen={null}
        weekStartDate="2024-01-08"
        fourWeeksStatus="pending"
        weeklyExpenseTrend={undefined}
      />,
    );

    expect(screen.getByRole("heading", { name: "週別支出推移" })).toBeInTheDocument();
    expect(screen.getByTestId("weekly-summary-metrics-loading")).toBeInTheDocument();
    expect(screen.queryByText("比較データなし")).not.toBeInTheDocument();
  });

  it("支出と収入の種別が判別できる", () => {
    renderWithProviders(
      <WeeklySummaryPanel
        {...productionPanelProps()}
        count={1}
        totalAmountYen={4280}
        totalIncomeYen={300000}
        incomeCount={1}
        byCategory={[]}
        prevWeekTotalAmountYen={null}
        receipts={[
          {
            _id: "expense-1",
            date: "2026-05-18",
            type: "expense",
            shopName: "スーパー北浜",
            itemName: "食料品",
            amountYen: 4280,
            categoryId: "cat-food",
            categoryName: "食費",
            categoryColor: "#AAB7C4",
            recordType: "expenseEntry",
          },
        ]}
        incomes={[
          {
            _id: "income-1",
            date: "2026-05-18",
            type: "income",
            bankName: "三菱UFJ銀行",
            amountYen: 300000,
            recordType: "expenseEntry",
          },
        ]}
        weekStartDate="2026-05-13"
        weeklyExpenseTrend={null}
      />,
    );

    expect(screen.getByText("支出")).toBeInTheDocument();
    expect(screen.getByText("収入")).toBeInTheDocument();
    expect(screen.getByLabelText("合計収入")).toHaveTextContent("300,000円");
    expect(screen.getByText("収入一覧（1件）")).toBeInTheDocument();
  });

  // 振り返りメモとセッション完了UIは Issue #309 で削除済み。
});
