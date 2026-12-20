import { MemoryRouter } from "react-router-dom";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { getCurrentMonth } from "../../../../lib/domain/common/month";
import { designTokens } from "../../../designTokens";
import {
  collectDocumentCssText,
  expectFocusVisibleOutline,
  findEmotionClassName,
} from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import bulkRegisterConfirmDialogSource from "../../ai-expense-queue/components/BulkRegisterConfirmDialog.tsx?raw";
import queueHeaderSource from "../../ai-expense-queue/components/QueueHeader.tsx?raw";
import queueReadyRegisterPanelSource from "../../ai-expense-queue/components/queue/QueueReadyRegisterPanel.tsx?raw";
import dashboardInputPanelSource from "../../dashboard/components/DashboardInputPanel.tsx?raw";
import dashboardMonthlySummaryLinkSource from "../../dashboard/components/DashboardMonthlySummaryLink.tsx?raw";
import dashboardSummaryLinkSource from "../../dashboard/components/DashboardSummaryLink.tsx?raw";
import dashboardYearlySummaryLinkSource from "../../dashboard/components/DashboardYearlySummaryLink.tsx?raw";
import dashboardPageSource from "../../dashboard/pages/DashboardPage.tsx?raw";
import expenseFormActionsSource from "../../expense-entry/components/ExpenseFormActions.tsx?raw";
import expenseFormHeadingSource from "../../expense-entry/components/ExpenseFormHeading.tsx?raw";
import incomeEntryFormSource from "../../expense-entry/components/IncomeEntryForm.tsx?raw";
import singleEntryFieldsSource from "../../expense-entry/components/SingleEntryFields.tsx?raw";
import expenseSearchFiltersSource from "../../expense-search/components/ExpenseSearchFilters.tsx?raw";
import historyCategoryChartSource from "../../expense-search/components/HistoryCategoryChart.tsx?raw";
import historyComparisonCardSource from "../../expense-search/components/HistoryComparisonCard.tsx?raw";
import historyMetricsPanelSource from "../../expense-search/components/HistoryMetricsPanel.tsx?raw";
import historyTrendChartSource from "../../expense-search/components/HistoryTrendChart.tsx?raw";
import expenseSearchPageSource from "../../expense-search/pages/ExpenseSearchPage.tsx?raw";
import firstEntryFormSource from "../../first-run/components/FirstEntryForm.tsx?raw";
import firstEntryPageSource from "../../first-run/pages/FirstEntryPage.tsx?raw";
import groupSettingsPanelSource from "../../group-admin/components/GroupSettingsPanel.tsx?raw";
import monthlySpendingCalendarPartsSource from "../../monthly-summary/components/MonthlySpendingCalendarParts.tsx?raw";
import monthlySummaryPageSource from "../../monthly-summary/pages/MonthlySummaryPage.tsx?raw";
import categorySettingsPanelSource from "../../settings/components/CategorySettingsPanel.tsx?raw";
import weekDaySettingsSectionsSource from "../../settings/components/WeekDaySettingsSections.tsx?raw";
import incomeListCardSource from "../../summary-shared/components/IncomeListCard.tsx?raw";
import receiptListCardSource from "../../summary-shared/components/ReceiptListCard.tsx?raw";
import weekWeatherBandSource from "../../week/components/WeekWeatherBand.tsx?raw";
import weeklyTrendChartSource from "../../weekly-summary/components/WeeklyTrendChart.tsx?raw";
import summaryPageSource from "../../weekly-summary/pages/SummaryPage.tsx?raw";
import yearlyMonthListSource from "../../yearly-summary/components/YearlyMonthList.tsx?raw";
import yearlySummaryPageSource from "../../yearly-summary/pages/YearlySummaryPage.tsx?raw";
import { GuidePage } from "./GuidePage";

function renderGuide() {
  return renderWithProviders(
    <MemoryRouter>
      <GuidePage />
    </MemoryRouter>,
  );
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function expectVisibleCopy(copy: string) {
  const matches = screen.getAllByText(new RegExp(escapeRegExp(copy)));
  expect(matches.length).toBeGreaterThan(0);
  expect(matches[0]).toBeVisible();
}

const screenCopySources = [
  { copy: "今日の1件", source: firstEntryPageSource },
  { copy: "レシートを撮ってAIに下書きしてもらう", source: firstEntryPageSource },
  { copy: "ダッシュボードへ", source: firstEntryPageSource },
  { copy: "種類", source: firstEntryFormSource },
  { copy: "保存する", source: firstEntryFormSource },
  { copy: "保存する", source: expenseFormActionsSource },
  { copy: "カテゴリ", source: singleEntryFieldsSource },
  { copy: "収入の内容・メモ", source: incomeEntryFormSource },
  { copy: "入力", source: expenseFormHeadingSource },
  { copy: "保存後も入力画面に留まり", source: expenseFormHeadingSource },
  { copy: "今週の記録", source: weekWeatherBandSource },
  { copy: "今日", source: weekWeatherBandSource },
  { copy: "入力", source: weekWeatherBandSource },
  { copy: "—", source: weekWeatherBandSource },
  { copy: "✓ 保存", source: weekWeatherBandSource },
  { copy: "支出・収入を入力する", source: dashboardInputPanelSource },
  { copy: "今週のサマリーを見る", source: dashboardSummaryLinkSource },
  { copy: "今月の月次サマリーを見る", source: dashboardMonthlySummaryLinkSource },
  { copy: "今年の年次サマリーを見る", source: dashboardYearlySummaryLinkSource },
  { copy: "今週のダッシュボード", source: dashboardPageSource },
  { copy: "レシート入力", source: queueHeaderSource },
  { copy: "画像を読み取る", source: queueHeaderSource },
  { copy: "カメラで撮影", source: queueHeaderSource },
  { copy: "まとめて登録", source: queueReadyRegisterPanelSource },
  { copy: "登録する", source: bulkRegisterConfirmDialogSource },
  { copy: "週次サマリー", source: summaryPageSource },
  { copy: "週別支出推移", source: weeklyTrendChartSource },
  { copy: "支出一覧", source: receiptListCardSource },
  { copy: "収入一覧", source: incomeListCardSource },
  { copy: "月次サマリー", source: monthlySummaryPageSource },
  { copy: "週ごとの支出", source: monthlySpendingCalendarPartsSource },
  { copy: "支出・収入一覧", source: monthlySpendingCalendarPartsSource },
  { copy: "月外", source: monthlySpendingCalendarPartsSource },
  { copy: "これから", source: monthlySpendingCalendarPartsSource },
  { copy: "今日", source: monthlySpendingCalendarPartsSource },
  { copy: "年次サマリー", source: yearlySummaryPageSource },
  { copy: "月ごとの支出", source: yearlyMonthListSource },
  { copy: "履歴検索", source: expenseSearchPageSource },
  { copy: "検索条件", source: expenseSearchFiltersSource },
  { copy: "結果の概要", source: historyMetricsPanelSource },
  { copy: "期間推移", source: historyTrendChartSource },
  { copy: "カテゴリ別支出", source: historyCategoryChartSource },
  { copy: "前期間との比較", source: historyComparisonCardSource },
  { copy: "カテゴリ", source: categorySettingsPanelSource },
  { copy: "週の設定", source: weekDaySettingsSectionsSource },
  { copy: "週の始まり", source: weekDaySettingsSectionsSource },
  { copy: "変更を保存", source: weekDaySettingsSectionsSource },
  { copy: "グループ", source: groupSettingsPanelSource },
] as const;

describe("GuidePage", () => {
  it("刷新後の画面名・ボタン名で最初の記録から見返しまでの流れを表示する", () => {
    renderGuide();

    expect(screen.getByRole("heading", { name: "使い方", level: 1 })).toBeInTheDocument();
    for (const heading of [
      "今日の1件",
      "入力",
      "レシート入力",
      "今週のダッシュボード",
      "週次サマリー",
      "月次サマリー",
      "年次サマリー",
      "履歴検索",
      "設定",
    ]) {
      expect(screen.getByRole("heading", { name: heading, level: 2 })).toBeInTheDocument();
    }

    for (const copy of [
      "グループを作ると「今日の1件」の画面が開きます",
      "金額を入れて種類を選び",
      "支出は金額とカテゴリ",
      "今日は「今日」",
      "入力対象の日は「入力」",
      "支出のない日は「—」",
      "その日の最初の支出へ移動",
      "週ごとの帯が縦に並び",
      "月の行を選ぶと",
      "「支出・収入を入力する」から入力画面へ",
      "下書き → 確認 → 登録",
    ]) {
      expectVisibleCopy(copy);
    }
    for (const { copy } of screenCopySources) {
      expectVisibleCopy(copy);
    }
  });

  it("ガイドの本文にURLのパスを表示しない", () => {
    const { container } = renderGuide();

    expect(container.textContent ?? "").not.toMatch(/\/[A-Za-z][A-Za-z0-9/_-]*/);
  });

  it("古い操作の説明や画面にないボタン名を表示しない", () => {
    renderGuide();

    expect(screen.queryByText(/完了済み/)).toBeNull();
    expect(screen.queryByText(/未完了/)).toBeNull();
    expect(screen.queryByText(/続けて記録するか、ホームへ戻ります/)).not.toBeInTheDocument();
    expect(screen.queryByText(/「保存」します/)).not.toBeInTheDocument();
    expect(screen.queryByText(/確認なしで登録/)).not.toBeInTheDocument();
    expect(screen.queryByText(/自動で登録/)).not.toBeInTheDocument();
    for (const copy of [
      "まずやること",
      "レシートから入力する",
      "履歴を検索する",
      "入力を始める",
      "検索を開く",
      "今月のサマリーを開く",
      "設定を開く",
      "ホームへ戻る",
    ]) {
      expect(screen.queryByText(copy)).not.toBeInTheDocument();
    }
  });

  it("ガイドで使う画面文言が画面の部品にも存在する", () => {
    for (const { copy, source } of screenCopySources) {
      expect(source).toContain(copy);
    }
  });

  it("主要画面への導線を刷新後の画面文言で提供する", () => {
    renderGuide();

    expect(screen.getByRole("link", { name: "支出・収入を入力する" })).toHaveAttribute(
      "href",
      "/weeks/current/input",
    );
    expect(screen.getByRole("link", { name: "今月の月次サマリーを見る" })).toHaveAttribute(
      "href",
      `/months/${getCurrentMonth()}`,
    );
    expect(screen.getByRole("link", { name: "履歴検索" })).toHaveAttribute("href", "/search");
    expect(screen.getByRole("link", { name: "設定" })).toHaveAttribute("href", "/settings");
  });

  it("枠付きPaperを使わず、順序付きの流れをlistで示す", () => {
    const { container } = renderGuide();

    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    const flow = screen.getByRole("list", { name: "使い方の流れ" });
    expect(flow).toBeInTheDocument();
    expect(flow.children).toHaveLength(9);
  });

  it("導線はキーボードフォーカスとタップ領域を保ち、波紋とreduced motion時の動きを抑える", async () => {
    const user = userEvent.setup();
    renderGuide();

    const inputLink = screen.getByRole("link", { name: "支出・収入を入力する" });
    expectFocusVisibleOutline(inputLink);
    expect(findEmotionClassName(inputLink, "min-height:\\s*44px")).toBeTruthy();
    expect(findEmotionClassName(inputLink, "transition:\\s*none")).toBeTruthy();

    const actionClassName = findEmotionClassName(inputLink, "white-space:\\s*normal");
    if (!actionClassName) {
      throw new Error("ガイド導線のemotionクラスが見つかりません");
    }
    const actionRule = collectDocumentCssText().match(
      new RegExp(`\\.${actionClassName}\\s*\\{([^}]*)\\}`),
    )?.[1];
    expect(actionRule).toBeTruthy();
    const borderRadii = Array.from(
      actionRule?.matchAll(/border-radius:\s*([^;]+);/g) ?? [],
      (match) => match[1],
    );
    expect(borderRadii.at(-1)).toBe(designTokens.radius.md);

    await user.click(inputLink);
    expect(inputLink.querySelector(".MuiTouchRipple-root")).toBeNull();
  });
});
