import "./MonthlySummaryPageTestMocks";
import { screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { jaJP } from "@mui/x-date-pickers/locales";
import "dayjs/locale/ja";
import { getCurrentMonth } from "../../../../lib/domain/common/month";
import { collectDocumentCssText, findEmotionClassName } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { getCurrentWeekStartDate } from "../../week";
import { MonthlySummaryPage } from "./MonthlySummaryPage";
import { useQueryMock, navigateMock, routeMonth } from "./MonthlySummaryPageTestMocks";

describe("MonthlySummaryPage（表示・遷移）", () => {
  it("月次の収支、カテゴリ、支出・収入一覧を表示する", () => {
    renderWithProviders(
      <MemoryRouter initialEntries={["/months/2026-07"]}>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <MonthlySummaryPage />
        </LocalizationProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "月次サマリー" })).toBeInTheDocument();
    const historyNavigation = screen.getByRole("navigation", { name: "履歴メニュー" });
    expect(within(historyNavigation).getByRole("link", { name: "月次サマリー" })).toHaveAttribute(
      "href",
      "/months/2026-07",
    );
    expect(within(historyNavigation).getByRole("link", { name: "月次サマリー" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(historyNavigation).getByRole("link", { name: "週次サマリー" })).toHaveAttribute(
      "href",
      `/weeks/${getCurrentWeekStartDate(3)}`,
    );
    expect(screen.getByLabelText("支出")).toHaveTextContent("1,200円");
    expect(screen.getByLabelText("収入")).toHaveTextContent("50,000円");
    expect(screen.getByLabelText("差引")).toHaveTextContent("+48,800円");
    expect(screen.getByTestId("monthly-summary-metrics")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "支出カテゴリ" })).toBeInTheDocument();
    expect(screen.getByTestId("monthly-category-breakdown")).toBeInTheDocument();
    expect(screen.getByText("金額 (円)")).toBeInTheDocument();
    expect(
      screen.getByText((_, element) => element?.getAttribute("data-value") === "1,200円"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("月次サマリーの支出一覧")).toBeInTheDocument();
    expect(screen.getByLabelText("月次サマリーの収入一覧")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "2026年の年次サマリーを見る" })).toHaveAttribute(
      "href",
      "/years/2026",
    );
  });

  it("共有サマリー部品をPaperで囲わずflatな区切り線で表示し、画面内の波紋を抑える", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <MemoryRouter initialEntries={["/months/2026-07"]}>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <MonthlySummaryPage />
        </LocalizationProvider>
      </MemoryRouter>,
    );

    const main = document.querySelector(".app-main");
    expect(main).not.toBeNull();
    expect(main!.querySelector(".paper-panel")).toBeNull();
    expect(main!.querySelector(".MuiPaper-root")).toBeNull();

    const surfaces = [
      main!.querySelector(".monthly-summary-metrics"),
      screen.getByRole("heading", { name: "支出カテゴリ" }).closest("section"),
      screen.getByLabelText("月次サマリーの支出一覧").closest(".weekly-receipt-panel"),
      screen.getByLabelText("月次サマリーの収入一覧").closest(".weekly-income-panel"),
    ];
    for (const surface of surfaces) {
      expect(surface).not.toBeNull();
      expect(surface).not.toHaveClass("paper-panel");
      expect(surface).not.toHaveClass("MuiPaper-root");
      expect(
        findEmotionClassName(surface!, "border-top:\\s*1px solid var\\(--color-border-subtle\\)"),
      ).toBeTruthy();
      const content = surface!.firstElementChild;
      expect(content).not.toBeNull();
      expect(findEmotionClassName(content!, "padding:\\s*var\\(--space-md\\) 0 0")).toBeTruthy();
    }

    const css = collectDocumentCssText();
    expect(css).toMatch(/\.Mui-focusVisible\s*\{[^}]*outline-width:\s*2px/i);

    await user.click(screen.getByRole("button", { name: /スーパー.*を編集$/ }));
    expect(document.querySelector(".MuiTouchRipple-root")).toBeNull();

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    expect(document.querySelector(".MuiTouchRipple-root")).toBeNull();
  });

  it("ユーザー設定の週開始曜日で週の行を並べる", () => {
    renderWithProviders(
      <MemoryRouter initialEntries={["/months/2026-07"]}>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <MonthlySummaryPage />
        </LocalizationProvider>
      </MemoryRouter>,
    );

    const firstWeekRow = screen.getByRole("list", {
      name: "2026年7月1日から2026年7月7日の週",
    });
    const items = within(firstWeekRow).getAllByRole("listitem");
    expect(items).toHaveLength(7);
    expect(items[0]).toHaveTextContent("水");
    expect(items[0]).toHaveTextContent("7/1");
  });

  it("データがない月は支出・収入の空状態を表示する", () => {
    useQueryMock.mockImplementation((_query: unknown, args: unknown) => {
      if (args && typeof args === "object" && "month" in args) {
        return {
          byCategory: [],
          count: 0,
          incomeCount: 0,
          incomes: [],
          netAmountYen: 0,
          receipts: [],
          totalAmountYen: 0,
          totalIncomeYen: 0,
        };
      }
      return [];
    });

    renderWithProviders(
      <MemoryRouter>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <MonthlySummaryPage />
        </LocalizationProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("navigation", { name: "履歴メニュー" })).toBeInTheDocument();
    expect(screen.getAllByText("この月の支出はまだありません").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("この月の収入はまだありません")).toBeInTheDocument();
  });
  it("月次データの読み込み中は画面枠とカードのローディングを表示する", () => {
    useQueryMock.mockImplementation((_query: unknown, args: unknown) => {
      if (args && typeof args === "object" && "month" in args) {
        return undefined;
      }
      return [];
    });

    const { container } = renderWithProviders(
      <MemoryRouter>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <MonthlySummaryPage />
        </LocalizationProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "月次サマリー" })).toBeInTheDocument();
    expect(container.querySelectorAll('[data-testid="monthly-metric-skeleton"]')).toHaveLength(3);
  });
  it("不正な月URLは当月へ置き換える", async () => {
    routeMonth.value = "2026-13";

    renderWithProviders(
      <MemoryRouter>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <MonthlySummaryPage />
        </LocalizationProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith(`/months/${getCurrentMonth()}`, { replace: true });
    });
  });
  it("前月・次月・今月の操作で安全な月へ遷移する", async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <MemoryRouter>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <MonthlySummaryPage />
        </LocalizationProvider>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "前月へ" }));
    await user.click(screen.getByRole("button", { name: "次月へ" }));
    await user.click(screen.getByRole("button", { name: "今月へ" }));

    expect(navigateMock).toHaveBeenNthCalledWith(1, "/months/2026-06");
    expect(navigateMock).toHaveBeenNthCalledWith(2, "/months/2026-08");
    expect(navigateMock).toHaveBeenNthCalledWith(3, "/months/2026-08");
  });
  it("年月ピッカーは年の選択中に移動せず、月確定後にURLと表示を更新する", async () => {
    const user = userEvent.setup();
    function CurrentPath() {
      return <output aria-label="現在のURL">{useLocation().pathname}</output>;
    }
    renderWithProviders(
      <MemoryRouter initialEntries={["/months/2026-08"]}>
        <LocalizationProvider
          adapterLocale="ja"
          dateAdapter={AdapterDayjs}
          localeText={jaJP.components.MuiLocalizationProvider.defaultProps.localeText}
        >
          <Routes>
            <Route path="/months/:month" element={<MonthlySummaryPage />} />
          </Routes>
          <CurrentPath />
        </LocalizationProvider>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "表示する月を選ぶ（現在: 2026年8月）" }));
    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /カレンダー表示から年選択表示に切り替える/ }),
    );
    await user.click(within(dialog).getByRole("radio", { name: /^2025$/ }));
    expect(screen.getByLabelText("現在のURL")).toHaveTextContent("/months/2026-08");
    await user.click(within(dialog).getByRole("radio", { name: /^8月$/ }));
    await waitFor(() =>
      expect(screen.getByLabelText("現在のURL")).toHaveTextContent("/months/2025-08"),
    );
    expect(
      screen.getByRole("button", { name: "表示する月を選ぶ（現在: 2025年8月）" }),
    ).toBeVisible();
    expect(screen.getByLabelText("2025年8月を選択")).toBeVisible();
  });

  it("カレンダーの日付選択で日別一覧へ遷移する", async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <MemoryRouter>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <MonthlySummaryPage />
        </LocalizationProvider>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: /2026年7月10日/ }));

    expect(navigateMock).toHaveBeenCalledWith("/months/2026-07?date=2026-07-10");
  });
  it("日付クエリがある場合はその日の支出・収入一覧へ絞り込む", async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <MemoryRouter initialEntries={["/months/2026-07?date=2026-07-10"]}>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <MonthlySummaryPage />
        </LocalizationProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "2026年7月10日の明細" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "月全体を見る" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /2026年7月10日/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const expenseList = screen.getByLabelText("2026年7月10日の支出一覧");
    expect(within(expenseList).getByText("スーパー")).toBeInTheDocument();
    expect(screen.getByText("この日の収入はまだありません")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "月全体を見る" }));
    expect(navigateMock).toHaveBeenCalledWith("/months/2026-07");
  });
  it("月外や不正な日付クエリは月全体へ戻す", async () => {
    renderWithProviders(
      <MemoryRouter initialEntries={["/months/2026-07?date=2026-02-31"]}>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <MonthlySummaryPage />
        </LocalizationProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith("/months/2026-07", { replace: true });
    });
  });
  describe("日付選択後の明細へのスクロールとフォーカス", () => {
    const detailHeadingName = "2026年7月10日の明細";

    afterEach(() => {
      vi.unstubAllGlobals();
      // jsdom は scrollIntoView を持たないため、テストごとに差し込んだスタブを外す
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    });

    it("日付を選ぶと明細の見出しへスクロールし、フォーカスを移す", async () => {
      const user = userEvent.setup();
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;

      renderWithProviders(
        <MemoryRouter>
          <LocalizationProvider dateAdapter={AdapterDayjs}>
            <MonthlySummaryPage />
          </LocalizationProvider>
        </MemoryRouter>,
      );

      await user.click(screen.getByRole("button", { name: /2026年7月10日/ }));

      const heading = await screen.findByRole("heading", { name: detailHeadingName });
      expect(heading).toHaveFocus();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
    });

    it("prefers-reduced-motion のときはアニメーション無しでスクロールする", async () => {
      const user = userEvent.setup();
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
      vi.stubGlobal(
        "matchMedia",
        vi.fn().mockImplementation((query: string) => ({
          matches: query === "(prefers-reduced-motion: reduce)",
          media: query,
          onchange: null,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          addListener: vi.fn(),
          removeListener: vi.fn(),
          dispatchEvent: vi.fn(() => false),
        })),
      );

      renderWithProviders(
        <MemoryRouter>
          <LocalizationProvider dateAdapter={AdapterDayjs}>
            <MonthlySummaryPage />
          </LocalizationProvider>
        </MemoryRouter>,
      );

      await user.click(screen.getByRole("button", { name: /2026年7月10日/ }));

      await screen.findByRole("heading", { name: detailHeadingName });
      expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "start" });
    });

    it("?date= 付きで開いた初回表示では、スクロールもフォーカス移動もしない", () => {
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;

      renderWithProviders(
        <MemoryRouter initialEntries={["/months/2026-07?date=2026-07-10"]}>
          <LocalizationProvider dateAdapter={AdapterDayjs}>
            <MonthlySummaryPage />
          </LocalizationProvider>
        </MemoryRouter>,
      );

      expect(screen.getByRole("heading", { name: detailHeadingName })).not.toHaveFocus();
      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });
});
