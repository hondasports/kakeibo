import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { summarizeYearlyTrend } from "../../../../lib/domain/receipt/yearlySummary";
import {
  collectDocumentCssText,
  collectEmotionDeclarations,
  expectFocusVisibleOutline,
  findEmotionClassName,
} from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { QuietInteractionThemeProvider } from "../../ui";
import { buildYearlyTrendChartData } from "../utils/yearlyTrendChartData";
import { YearlyTrendChart } from "./YearlyTrendChart";

const { useReducedMotionMock } = vi.hoisted(() => ({ useReducedMotionMock: vi.fn() }));

vi.mock("framer-motion", () => ({
  useReducedMotion: () => useReducedMotionMock(),
}));

function renderWithQuietTheme(ui: ReactElement) {
  return renderWithProviders(<QuietInteractionThemeProvider>{ui}</QuietInteractionThemeProvider>);
}

const chartData = buildYearlyTrendChartData(
  summarizeYearlyTrend({
    year: "2026",
    months: [
      {
        month: "2026-08",
        expenses: [{ amountYen: 3000, categoryId: "food" }],
        incomes: [{ amountYen: 180000 }],
      },
    ],
    categoryInfoMap: new Map([["food", { name: "食費", color: "#8B5E3C" }]]),
  }),
);

describe("YearlyTrendChart", () => {
  beforeEach(() => {
    useReducedMotionMock.mockReturnValue(false);
  });

  it("収支の折れ線グラフを表示する", () => {
    renderWithQuietTheme(
      <YearlyTrendChart chartData={chartData} mode="balance" onModeChange={vi.fn()} />,
    );

    expect(screen.getByRole("heading", { name: "月ごとの収支推移" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /月ごとの収支推移グラフ/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "収支の折れ線グラフ" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("グラフの月と金額ラベルを等幅数字で描く", () => {
    renderWithQuietTheme(
      <YearlyTrendChart chartData={chartData} mode="balance" onModeChange={vi.fn()} />,
    );

    expect(collectDocumentCssText()).toMatch(
      /\.css-[^\s{]+\s+text\s*\{[^}]*font-variant-numeric:\s*tabular-nums/,
    );
  });

  it("カテゴリ別の積み上げ面グラフへ切り替えられる", async () => {
    const user = userEvent.setup();
    const onModeChange = vi.fn();

    renderWithQuietTheme(
      <YearlyTrendChart chartData={chartData} mode="balance" onModeChange={onModeChange} />,
    );

    await user.click(screen.getByRole("button", { name: /カテゴリ別の積み上げ面グラフ/ }));
    expect(onModeChange).toHaveBeenCalledWith("category");
  });

  it("データが無いときは空状態を表示する", () => {
    const emptyData = buildYearlyTrendChartData(
      summarizeYearlyTrend({
        year: "2026",
        months: [],
        categoryInfoMap: new Map(),
      }),
    );

    renderWithQuietTheme(
      <YearlyTrendChart chartData={emptyData} mode="balance" onModeChange={vi.fn()} />,
    );

    expect(screen.getByTestId("yearly-trend-chart-empty")).toHaveTextContent(
      "月ごとの収支データがあると表示されます",
    );
  });

  it("読み込み中はスケルトンを表示する", () => {
    renderWithQuietTheme(<YearlyTrendChart isLoading mode="balance" onModeChange={vi.fn()} />);

    expect(screen.getByTestId("yearly-trend-chart-loading")).toBeInTheDocument();
  });

  it("カテゴリ別グラフと空状態を表示する", () => {
    renderWithQuietTheme(
      <YearlyTrendChart chartData={chartData} mode="category" onModeChange={vi.fn()} />,
    );
    expect(screen.getByRole("img", { name: /カテゴリ別の積み上げ面グラフ/ })).toBeInTheDocument();

    const emptyData = buildYearlyTrendChartData(
      summarizeYearlyTrend({
        year: "2026",
        months: [],
        categoryInfoMap: new Map(),
      }),
    );
    renderWithQuietTheme(
      <YearlyTrendChart chartData={emptyData} mode="category" onModeChange={vi.fn()} />,
    );
    expect(screen.getByText("カテゴリ別の支出データがあると表示されます")).toBeInTheDocument();
  });

  it("Y軸の目盛りは1本の軸の中で円と万円を混ぜない", () => {
    const { container } = renderWithQuietTheme(
      <YearlyTrendChart chartData={chartData} mode="balance" onModeChange={vi.fn()} />,
    );

    const tickLabels = Array.from(
      container.querySelectorAll('[data-testid="yearly-trend-chart"] svg text'),
    )
      .map((node) => node.textContent ?? "")
      .filter((text) => text.endsWith("円"));

    expect(tickLabels.length).toBeGreaterThan(0);
    expect(tickLabels.every((text) => text.endsWith("万円"))).toBe(true);
  });

  it("カテゴリ別モードは描く支出の積み上げだけで軸を決め、収入の大きさで万円表記にしない", () => {
    const expenseOnlyData = buildYearlyTrendChartData(
      summarizeYearlyTrend({
        year: "2026",
        months: [
          {
            month: "2026-08",
            expenses: [{ amountYen: 300, categoryId: "food" }],
            incomes: [{ amountYen: 180000 }],
          },
        ],
        categoryInfoMap: new Map([["food", { name: "食費", color: "#8B5E3C" }]]),
      }),
    );
    const { container } = renderWithQuietTheme(
      <YearlyTrendChart chartData={expenseOnlyData} mode="category" onModeChange={vi.fn()} />,
    );

    const tickLabels = Array.from(
      container.querySelectorAll('[data-testid="yearly-trend-chart"] svg text'),
    )
      .map((node) => node.textContent ?? "")
      .filter((text) => text.endsWith("円"));

    expect(tickLabels.length).toBeGreaterThan(0);
    expect(tickLabels.some((text) => text.endsWith("万円"))).toBe(false);
  });

  it("chartDataが無くても空状態を表示する", () => {
    renderWithQuietTheme(<YearlyTrendChart mode="balance" onModeChange={vi.fn()} />);
    expect(screen.getByTestId("yearly-trend-chart-empty")).toBeInTheDocument();
  });

  it("選択中の表示切替をもう一度押してもモードは変えない", async () => {
    const user = userEvent.setup();
    const onModeChange = vi.fn();

    renderWithQuietTheme(
      <YearlyTrendChart chartData={chartData} mode="balance" onModeChange={onModeChange} />,
    );

    await user.click(screen.getByRole("button", { name: "収支の折れ線グラフ" }));
    expect(onModeChange).not.toHaveBeenCalled();
  });

  it("グラフをPaperで囲わない", () => {
    const { container } = renderWithQuietTheme(
      <YearlyTrendChart chartData={chartData} mode="balance" onModeChange={vi.fn()} />,
    );

    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    expect(container.querySelector(".paper-panel")).toBeNull();
  });

  it("表示切替は選択状態を太字と下線でも示し、波紋を出さずfocus-visibleの輪郭を持つ", async () => {
    const user = userEvent.setup();
    renderWithQuietTheme(
      <YearlyTrendChart chartData={chartData} mode="balance" onModeChange={vi.fn()} />,
    );

    const balanceButton = screen.getByRole("button", { name: "収支の折れ線グラフ" });
    expect(findEmotionClassName(balanceButton, "font-weight:\\s*700")).toBeTruthy();
    expect(findEmotionClassName(balanceButton, "box-shadow:\\s*inset")).toBeTruthy();
    expect(findEmotionClassName(balanceButton, "background-color:\\s*transparent")).toBeTruthy();
    const selectedRuleBodies = Array.from(
      collectDocumentCssText().matchAll(/\.css-[^\s{]+\.Mui-selected\s*\{([^}]*)\}/g),
    )
      .map((match) => match[1])
      .join("\n");
    expect(selectedRuleBodies).toMatch(/background-color:\s*transparent/);
    expectFocusVisibleOutline(balanceButton);

    await user.click(screen.getByRole("button", { name: "カテゴリ別の積み上げ面グラフ" }));
    expect(document.querySelector(".MuiTouchRipple-root")).toBeNull();
  });

  it("prefers-reduced-motion のとき表示切替のtransitionを止める", () => {
    useReducedMotionMock.mockReturnValue(true);
    renderWithQuietTheme(
      <YearlyTrendChart chartData={chartData} mode="balance" onModeChange={vi.fn()} />,
    );

    const balanceButton = screen.getByRole("button", { name: "収支の折れ線グラフ" });
    expect(collectEmotionDeclarations(balanceButton)).toMatch(/transition:\s*none/);
  });
});
