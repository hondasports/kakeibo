import type { ReactNode } from "react";
import { ThemeProvider } from "@mui/material";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { theme } from "../../../theme";
import { FirstEntryPage } from "./FirstEntryPage";

const { createExpenseEntriesMock, useQueryMock, useWeekSessionMock } = vi.hoisted(() => ({
  createExpenseEntriesMock: vi.fn(),
  useQueryMock: vi.fn(),
  useWeekSessionMock: vi.fn(),
}));

vi.mock("../../../../convex/_generated/api", () => ({
  api: {
    groups: { queries: { getMyGroup: "groups.queries.getMyGroup" } },
    categories: { queries: { listActive: "categories.queries.listActive" } },
    receipts: {
      summaries: {
        getWeekSummaryWithCategories: "receipts.summaries.getWeekSummaryWithCategories",
      },
    },
    expenseEntries: {
      mutations: { createExpenseEntries: "expenseEntries.mutations.createExpenseEntries" },
    },
  },
}));

vi.mock("convex/react", () => ({
  useQuery: (ref: string, args: unknown) => useQueryMock(ref, args),
  useMutation: () => createExpenseEntriesMock,
}));

// 帯の入れ替えの動きは jsdom では進まないため、即時に切り替える設定で中身だけを確かめる。
// 動きの有無は WeekWeatherBand.test.tsx で確かめている
vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framer-motion")>();
  return { ...actual, useReducedMotion: () => true };
});

vi.mock("../../dashboard", () => ({
  useWeekSession: () => useWeekSessionMock(),
}));

const categories = [
  { _id: "cat-food", name: "食費", color: "#8B5E3C" },
  { _id: "cat-daily", name: "日用品", color: "#A6B28B" },
];

let receipts: Array<{ date: string; amountYen: number }> = [];

function getDayCell(dateLabel: string) {
  const list = screen.getByRole("list", { name: "今週の記録" });
  const cell = within(list)
    .getAllByRole("listitem")
    .find((item) => item.textContent?.includes(dateLabel));
  if (!cell) throw new Error(`cell not found: ${dateLabel}`);
  return cell;
}

function renderPage() {
  return renderWithProviders(
    <MemoryRouter>
      <FirstEntryPage />
    </MemoryRouter>,
  );
}

describe("FirstEntryPage", () => {
  beforeEach(() => {
    // 2026-12-09（水）12:00 JST。週は月曜始まり（12/7〜12/13）
    vi.useFakeTimers({ now: new Date("2026-12-09T03:00:00Z"), shouldAdvanceTime: true });
    receipts = [];
    createExpenseEntriesMock.mockReset();
    createExpenseEntriesMock.mockResolvedValue(["entry-1"]);
    useWeekSessionMock.mockReturnValue({
      weekSession: { weekStartDate: "2026-12-07", weekEndDate: "2026-12-13", status: "draft" },
      sessionError: "",
      isLoading: false,
      retrySession: vi.fn(),
    });
    useQueryMock.mockImplementation((ref: string) => {
      if (ref === "groups.queries.getMyGroup") return { _id: "group-a", name: "家族用" };
      if (ref === "categories.queries.listActive") return categories;
      if (ref === "receipts.summaries.getWeekSummaryWithCategories") return { receipts };
      return undefined;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("週のセッションの開始日で帯を並べ、今日を強調し、週の集計を問い合わせる", () => {
    renderPage();

    const items = within(screen.getByRole("list", { name: "今週の記録" })).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("月");
    expect(getDayCell("12/9")).toHaveAttribute("aria-current", "date");
    expect(useQueryMock).toHaveBeenCalledWith("receipts.summaries.getWeekSummaryWithCategories", {
      weekStartDate: "2026-12-07",
    });
    expect(
      screen.getByText("今週はまだ記録がありません。今日から始めましょう。"),
    ).toBeInTheDocument();
  });

  it("日付は週の開始日から今日までを選べ、初期値は今日", () => {
    renderPage();

    const dateSelect = screen.getByRole("combobox", { name: "日付" });
    expect(dateSelect).toHaveDisplayValue("12/9（水）今日");
    expect(
      within(dateSelect)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["12/7（月）", "12/8（火）", "12/9（水）今日"]);
  });

  it("保存するとその日のマスに「保存」の目印が付き、金額を入力し始めると外れる", async () => {
    // Convex の購読が、保存の完了とともに保存後の集計を返す状態を再現する
    createExpenseEntriesMock.mockImplementation(async () => {
      receipts = [{ date: "2026-12-09", amountYen: 1280 }];
      return ["entry-1"];
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();

    await user.type(screen.getByRole("textbox", { name: "金額" }), "1280");
    await user.click(screen.getByRole("button", { name: "保存する" }));

    expect(await screen.findByText("✓ 保存")).toBeInTheDocument();
    expect(getDayCell("12/9")).toHaveTextContent("✓ 保存");
    expect(getDayCell("12/9")).toHaveTextContent("1件");
    expect(screen.getByText(/今日 1件 1,280円/)).toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: "金額" }), "5");

    expect(screen.queryByText("✓ 保存")).not.toBeInTheDocument();
    expect(getDayCell("12/9")).toHaveTextContent("1件");
  });

  it("AIレシート入力・使い方・ダッシュボードへ進める", () => {
    renderPage();

    expect(
      screen.getByRole("link", { name: "レシートを撮ってAIに下書きしてもらう" }),
    ).toHaveAttribute("href", "/weeks/current/input");
    expect(screen.getByRole("link", { name: "使い方を見る" })).toHaveAttribute("href", "/guide");
    expect(screen.getByRole("link", { name: "ダッシュボードへ" })).toHaveAttribute("href", "/");
  });

  it("初回の流れで、いまが最初の1件の段階であることを示す", () => {
    renderPage();

    expect(screen.getByRole("list", { name: "はじめての流れ" })).toHaveTextContent(
      "1. サインイン（済）2. グループを作る（済）3. 最初の1件",
    );
    expect(screen.getByText("3. 最初の1件")).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("heading", { level: 1, name: "今日の1件" })).toBeInTheDocument();
  });

  it("週の集計を読み込み中は帯の代わりに読み込み中を示す", () => {
    useQueryMock.mockImplementation((ref: string) => {
      if (ref === "groups.queries.getMyGroup") return { _id: "group-a", name: "家族用" };
      if (ref === "categories.queries.listActive") return categories;
      return undefined;
    });
    renderPage();

    expect(screen.queryByRole("list", { name: "今週の記録" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("今週の記録を読み込み中")).toBeInTheDocument();
  });

  it("週のセッションを準備できなければ再試行を出す", async () => {
    const retrySession = vi.fn();
    useWeekSessionMock.mockReturnValue({
      weekSession: null,
      sessionError: "今週のデータを読み込めませんでした。",
      isLoading: false,
      retrySession,
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();

    await user.click(screen.getByRole("button", { name: "再試行" }));
    expect(retrySession).toHaveBeenCalled();
  });

  it("利用グループが切り替わると、入力中の金額・お店が初期状態に戻る", async () => {
    let activeGroup = { _id: "group-a", name: "家族用" };
    let activeCategories = categories;
    useQueryMock.mockImplementation((ref: string) => {
      if (ref === "groups.queries.getMyGroup") return activeGroup;
      if (ref === "categories.queries.listActive") return activeCategories;
      if (ref === "receipts.summaries.getWeekSummaryWithCategories") return { receipts };
      return undefined;
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    // 同じ Provider のまま描き直し、グループ切り替えだけでフォームが初期化されることを確かめる
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemeProvider theme={theme}>
        <MemoryRouter>{children}</MemoryRouter>
      </ThemeProvider>
    );
    const { rerender } = render(<FirstEntryPage />, { wrapper });

    await user.type(screen.getByRole("textbox", { name: "金額" }), "1280");
    await user.type(screen.getByRole("textbox", { name: "お店（任意）" }), "薬局");

    activeGroup = { _id: "group-b", name: "個人用" };
    activeCategories = [{ _id: "cat-personal", name: "交際費", color: "#4A6B8A" }];
    rerender(<FirstEntryPage />);

    expect(screen.getByRole("textbox", { name: "金額" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "お店（任意）" })).toHaveValue("");
  });

  it("画面を開いたままJSTの日付が変わると、帯・日付候補・保存日付が新しい今日に更新される", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();

    expect(getDayCell("12/9")).toHaveAttribute("aria-current", "date");
    expect(screen.getByRole("combobox", { name: "日付" })).toHaveDisplayValue("12/9（水）今日");

    // 2026-12-09 12:00 JST -> 2026-12-10 00:00 JST（12時間後）
    await act(async () => {
      vi.advanceTimersByTime(12 * 60 * 60 * 1000);
    });

    expect(getDayCell("12/10")).toHaveAttribute("aria-current", "date");
    expect(screen.getByRole("combobox", { name: "日付" })).toHaveDisplayValue("12/10（木）今日");

    await user.type(screen.getByRole("textbox", { name: "金額" }), "900");
    await user.click(screen.getByRole("button", { name: "保存する" }));
    expect(createExpenseEntriesMock).toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-12-10" }),
    );
  });

  it("送信時に今日がずれていたら保存せず日付を再同期し、再確認後は新しい今日で保存する", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();

    await user.type(screen.getByRole("textbox", { name: "金額" }), "700");
    expect(screen.getByRole("combobox", { name: "日付" })).toHaveDisplayValue("12/9（水）今日");

    // タイマーが発火する前にシステム時刻だけ 2026-12-10 00:05 JST へ進め、表示だけが古い状態を作る
    vi.setSystemTime(new Date("2026-12-09T15:05:00Z"));
    await user.click(screen.getByRole("button", { name: "保存する" }));

    expect(createExpenseEntriesMock).not.toHaveBeenCalled();
    expect(screen.getByText(/日付が切り替わりました/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "金額" })).toHaveValue("700");
    expect(screen.getByRole("combobox", { name: "日付" })).toHaveDisplayValue("12/10（木）今日");

    await user.click(screen.getByRole("button", { name: "保存する" }));

    expect(createExpenseEntriesMock).toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-12-10" }),
    );
  });

  it("JSTで週をまたぐと週セッションを取り直す", async () => {
    const retrySession = vi.fn();
    useWeekSessionMock.mockReturnValue({
      weekSession: { weekStartDate: "2026-12-07", weekEndDate: "2026-12-13", status: "draft" },
      sessionError: "",
      isLoading: false,
      retrySession,
    });
    renderPage();

    // 2026-12-09 12:00 JST -> 2026-12-14 00:05 JST（翌週の月曜）
    vi.setSystemTime(new Date("2026-12-13T15:05:00Z"));
    await act(async () => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(retrySession).toHaveBeenCalledTimes(1);
  });

  it("週をまたいだ直後に週セッションの更新待ちの間は、入力を残したまま保存できず表示外の日付で支出を作らない", async () => {
    vi.setSystemTime(new Date("2026-12-13T14:55:00Z")); // 2026-12-13 23:55 JST
    const retrySession = vi.fn();
    let currentWeekSession = {
      weekStartDate: "2026-12-07",
      weekEndDate: "2026-12-13",
      status: "draft" as const,
    };
    useWeekSessionMock.mockImplementation(() => ({
      weekSession: currentWeekSession,
      sessionError: "",
      isLoading: false,
      retrySession,
    }));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemeProvider theme={theme}>
        <MemoryRouter>{children}</MemoryRouter>
      </ThemeProvider>
    );
    const { rerender } = render(<FirstEntryPage />, { wrapper });

    await user.type(screen.getByRole("textbox", { name: "金額" }), "1280");
    await user.type(screen.getByRole("textbox", { name: "お店（任意）" }), "スーパー");

    // 2026-12-14 00:05 JST（翌週の月曜）。retrySession が呼ばれても weekSession はまだ古いまま
    vi.setSystemTime(new Date("2026-12-13T15:05:00Z"));
    await act(async () => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(retrySession).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("textbox", { name: "金額" })).toHaveValue("1280");
    expect(screen.getByRole("textbox", { name: "お店（任意）" })).toHaveValue("スーパー");
    expect(screen.getByRole("combobox", { name: "日付" })).not.toHaveDisplayValue("12/7（月）");
    expect(screen.getByText(/今週の日付を更新しています/)).toBeInTheDocument();
    const submitButton = screen.getByRole("button", { name: "保存する" });
    expect(submitButton).toBeDisabled();
    fireEvent.submit(submitButton.closest("form")!);
    expect(createExpenseEntriesMock).not.toHaveBeenCalled();

    // 新しい週セッションが届くと今日の日付が表示され、入力済みの内容で保存できる
    currentWeekSession = {
      weekStartDate: "2026-12-14",
      weekEndDate: "2026-12-20",
      status: "draft",
    };
    rerender(<FirstEntryPage />);

    expect(screen.getByRole("combobox", { name: "日付" })).toHaveDisplayValue("12/14（月）今日");
    expect(submitButton).toBeEnabled();
    await user.click(submitButton);
    expect(createExpenseEntriesMock).toHaveBeenCalledWith({
      date: "2026-12-14",
      shopName: "スーパー",
      items: [{ categoryId: "cat-food", amountYen: 1280, title: "スーパー" }],
    });
  });

  it("日付を選んだまま新しい週へ切り替わっても、前週の日付が今日に置き換わって保存されない", async () => {
    vi.setSystemTime(new Date("2026-12-13T03:00:00Z")); // 2026-12-13 12:00 JST
    const retrySession = vi.fn();
    let currentWeekSession = {
      weekStartDate: "2026-12-07",
      weekEndDate: "2026-12-13",
      status: "draft" as const,
    };
    useWeekSessionMock.mockImplementation(() => ({
      weekSession: currentWeekSession,
      sessionError: "",
      isLoading: false,
      retrySession,
    }));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemeProvider theme={theme}>
        <MemoryRouter>{children}</MemoryRouter>
      </ThemeProvider>
    );
    const { rerender } = render(<FirstEntryPage />, { wrapper });

    await user.type(screen.getByRole("textbox", { name: "金額" }), "1280");
    await user.type(screen.getByRole("textbox", { name: "お店（任意）" }), "スーパー");
    await user.selectOptions(screen.getByRole("combobox", { name: "日付" }), "12/12（土）");

    // 2026-12-14 09:00 JST になり、週セッションも新しい週へ切り替わる
    vi.setSystemTime(new Date("2026-12-14T00:00:00Z"));
    currentWeekSession = {
      weekStartDate: "2026-12-14",
      weekEndDate: "2026-12-20",
      status: "draft",
    };
    await act(async () => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    rerender(<FirstEntryPage />);

    expect(screen.getByRole("textbox", { name: "金額" })).toHaveValue("1280");
    expect(screen.getByRole("textbox", { name: "お店（任意）" })).toHaveValue("スーパー");
    const dateSelect = screen.getByRole("combobox", { name: "日付" });
    expect(dateSelect).not.toHaveDisplayValue("12/14（月）今日");
    expect(dateSelect).toHaveAccessibleDescription(/日付を選び直すと保存できます/);
    expect(within(dateSelect).getByRole("option", { name: "日付を選び直す" })).toBeInTheDocument();
    const submitButton = screen.getByRole("button", { name: "保存する" });
    expect(submitButton).toBeDisabled();
    fireEvent.submit(submitButton.closest("form")!);
    expect(createExpenseEntriesMock).not.toHaveBeenCalled();

    // 利用者が新しい日付を選び直すと保存できる
    await user.selectOptions(dateSelect, "12/14（月）今日");
    expect(submitButton).toBeEnabled();
    await user.click(submitButton);
    expect(createExpenseEntriesMock).toHaveBeenCalledWith({
      date: "2026-12-14",
      shopName: "スーパー",
      items: [{ categoryId: "cat-food", amountYen: 1280, title: "スーパー" }],
    });
  });
});
