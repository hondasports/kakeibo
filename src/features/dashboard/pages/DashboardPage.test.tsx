import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName } from "convex/server";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TEST_VIEWPORT_WIDTH, stubViewportWidth } from "../../../test/viewport";
import { DashboardPage } from "./DashboardPage";

const { retrySessionMock, todayInJapanState, useQueryMock } = vi.hoisted(() => ({
  retrySessionMock: vi.fn(),
  todayInJapanState: { value: "2026-06-17" },
  useQueryMock: vi.fn(),
}));

vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
}));

vi.mock("../hooks/useWeekSession", () => ({
  useWeekSession: vi.fn(),
}));

vi.mock("../../../../lib/domain/common/date", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../lib/domain/common/date")>();
  return {
    ...actual,
    getTodayDateStringInJapan: () => todayInJapanState.value,
  };
});

// 帯の入れ替えの動きは jsdom では進まないため、即時に切り替える設定で中身だけを確かめる。
// 動きの有無は WeekWeatherBand.test.tsx で確かめている
vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framer-motion")>();
  return { ...actual, useReducedMotion: () => true };
});

vi.mock("../../ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../ui")>();
  return {
    ...actual,
    AnimatedCounter: ({ suffix, value }: { suffix?: string; value: number }) => (
      <span data-value={`${value.toLocaleString("ja-JP")}${suffix ?? ""}`}>
        {`${value.toLocaleString("ja-JP")}${suffix ?? ""}`}
      </span>
    ),
    SuzumemoLoadingState: () => <div data-testid="loading">loading</div>,
  };
});

import { useWeekSession } from "../hooks/useWeekSession";

const useWeekSessionMock = vi.mocked(useWeekSession);

function mockWeekSummary(
  summaryOverrides: Record<string, unknown> = {},
  latestRecordDate: string | null | undefined = "2026-06-10",
) {
  useQueryMock.mockImplementation((...args: unknown[]) => {
    const queryArgs = args[1] as { month?: string; weekStartDate?: string } | "skip" | undefined;
    if (queryArgs === "skip") return undefined;
    const queryName = getFunctionName(args[0] as Parameters<typeof getFunctionName>[0]);
    if (queryName === "receipts/summaries:getLatestRecordDate") {
      return latestRecordDate;
    }
    if (queryArgs?.weekStartDate) {
      return {
        byCategory: [],
        count: 3,
        incomeCount: 1,
        prevWeekTotalAmountYen: 2000,
        receipts: [
          { date: "2026-06-15", amountYen: 1200 },
          { date: "2026-06-15", amountYen: 500 },
          { date: "2026-06-17", amountYen: 800 },
        ],
        totalAmountYen: 2500,
        totalIncomeYen: 5000,
        ...summaryOverrides,
      };
    }
    if (queryArgs?.month) {
      return { totalAmountYen: 40_000 };
    }
    return { monthlyBudgetYen: 100_000 };
  });
}

function mockWeekSummaryByWeek() {
  const summaries: Record<string, Record<string, unknown>> = {
    "2026-06-01": {
      byCategory: [],
      count: 1,
      incomeCount: 0,
      prevWeekTotalAmountYen: null,
      receipts: [{ date: "2026-06-01", amountYen: 2000 }],
      totalAmountYen: 2000,
      totalIncomeYen: 0,
    },
    "2026-06-08": {
      byCategory: [
        {
          categoryColor: "#8B5E3C",
          categoryId: "past-category",
          categoryName: "過去の食費",
          count: 1,
          totalAmountYen: 1000,
        },
      ],
      count: 1,
      incomeCount: 0,
      prevWeekTotalAmountYen: 2000,
      receipts: [{ date: "2026-06-08", amountYen: 1000 }],
      totalAmountYen: 1000,
      totalIncomeYen: 0,
    },
    "2026-06-15": {
      byCategory: [
        {
          categoryColor: "#6F7F55",
          categoryId: "current-category",
          categoryName: "今週の食費",
          count: 1,
          totalAmountYen: 3000,
        },
      ],
      count: 1,
      incomeCount: 0,
      prevWeekTotalAmountYen: 1000,
      receipts: [{ date: "2026-06-15", amountYen: 3000 }],
      totalAmountYen: 3000,
      totalIncomeYen: 0,
    },
  };

  useQueryMock.mockImplementation((...args: unknown[]) => {
    const queryArgs = args[1] as { month?: string; weekStartDate?: string } | "skip" | undefined;
    if (queryArgs === "skip") return undefined;
    const queryName = getFunctionName(args[0] as Parameters<typeof getFunctionName>[0]);
    if (queryName === "receipts/summaries:getLatestRecordDate") {
      return "2026-06-10";
    }
    if (queryArgs?.weekStartDate) {
      return summaries[queryArgs.weekStartDate];
    }
    if (queryArgs?.month) {
      return { totalAmountYen: 40_000 };
    }
    return { monthlyBudgetYen: 100_000 };
  });
}

function getWeekSummaryRequestArgs() {
  return useQueryMock.mock.calls
    .filter(
      ([reference]) =>
        getFunctionName(reference as Parameters<typeof getFunctionName>[0]) ===
        "receipts/summaries:getWeekSummaryWithCategories",
    )
    .map(([, args]) => args);
}

function getDayCell(dateLabel: string, listName = "今週の記録") {
  const list = screen.getByRole("list", { name: listName });
  const cell = within(list)
    .getAllByRole("listitem")
    .find((item) => item.textContent?.includes(dateLabel));
  if (!cell) throw new Error(`cell not found: ${dateLabel}`);
  return cell;
}

function getDayButton(dateLabel: string) {
  return within(getDayCell(dateLabel)).getByRole("button");
}

function LocationProbe() {
  const location = useLocation();
  return (
    <div
      data-testid="location-probe"
      data-pathname={location.pathname}
      data-search={location.search}
      data-state={JSON.stringify(location.state)}
    />
  );
}

describe("DashboardPage", () => {
  beforeEach(() => {
    stubViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH);
    todayInJapanState.value = "2026-06-17";
    retrySessionMock.mockReset();
    useQueryMock.mockReset();
    useWeekSessionMock.mockReturnValue({
      isLoading: false,
      retrySession: retrySessionMock,
      sessionError: "",
      setWeekSession: vi.fn(),
      weekSession: {
        status: "draft",
        weekEndDate: "2026-06-21",
        weekStartDate: "2026-06-15",
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("セッション読み込み中はローディングを表示する", () => {
    useWeekSessionMock.mockReturnValue({
      isLoading: true,
      retrySession: retrySessionMock,
      sessionError: "",
      setWeekSession: vi.fn(),
      weekSession: null,
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("loading")).toBeInTheDocument();
  });

  it("セッションエラー時はエラーと再試行ボタンを表示し、再試行を実行できる", async () => {
    const user = userEvent.setup();
    useWeekSessionMock.mockReturnValue({
      isLoading: false,
      retrySession: retrySessionMock,
      sessionError: "週次セッションの読み込みに失敗しました。もう一度お試しください。",
      setWeekSession: vi.fn(),
      weekSession: null,
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByText("週次セッションの読み込みに失敗しました。もう一度お試しください。"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "再試行" }));

    expect(retrySessionMock).toHaveBeenCalledOnce();
  });

  it("今週7日の帯を主役として上部に表示し、PCでは日ごとの件数と合計を出す", () => {
    mockWeekSummary();

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    const band = screen.getByRole("list", { name: "今週の記録" });
    const items = within(band).getAllByRole("listitem");
    expect(items).toHaveLength(7);
    expect(items[0]).toHaveTextContent("月");
    expect(items[6]).toHaveTextContent("日");
    expect(getDayCell("6/15")).toHaveTextContent("2件");
    expect(getDayCell("6/15")).toHaveTextContent("1,700円");
    expect(getDayButton("6/17")).toHaveAttribute("aria-current", "date");
    expect(getDayCell("6/17")).toHaveTextContent("今日");
    expect(getDayCell("6/16")).toHaveTextContent("—");
    expect(getDayCell("6/16")).toHaveTextContent("記録なし");

    const heading = screen.getByRole("heading", { name: "今週のダッシュボード" });
    const inputLink = screen.getByRole("link", { name: "支出・収入を入力する" });
    expect(heading.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(band.compareDocumentPosition(inputLink) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("週ナビゲーターで過去週の帯と概況だけに切り替え、入力と集計は今週のままにする", async () => {
    const user = userEvent.setup();
    mockWeekSummaryByWeek();

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    const previousButton = screen.getByRole("button", { name: "前の週へ" });
    const currentBand = screen.getByRole("list", { name: "今週の記録" });
    expect(
      previousButton.compareDocumentPosition(currentBand) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "次の週へ" })).toBeDisabled();
    expect(screen.getByTestId("dashboard-week-overview")).toHaveTextContent(
      "先週より 2,000円 多め",
    );
    expect(getWeekSummaryRequestArgs()).toContain("skip");
    expect(getWeekSummaryRequestArgs()).not.toContainEqual({ weekStartDate: "2026-06-08" });

    await user.click(previousButton);

    expect(screen.getByText("2026年6月8日 - 6月14日")).toBeInTheDocument();
    expect(getDayCell("6/8", "表示中の週の記録")).toHaveTextContent("1件");
    expect(getDayCell("6/8", "表示中の週の記録")).toHaveTextContent("1,000円");
    expect(screen.getByTestId("dashboard-week-overview")).toHaveTextContent(
      "先週より 1,000円 少なめ",
    );
    expect(document.querySelector('[data-week-flip-motion="none"]')).not.toBeNull();
    expect(getWeekSummaryRequestArgs()).toContainEqual({ weekStartDate: "2026-06-08" });

    expect(screen.getByRole("link", { name: "支出・収入を入力する" })).toHaveAttribute(
      "href",
      "/weeks/current/input",
    );
    expect(screen.getByText(/集計期間：6\/15（月）〜6\/21（日）/)).toBeInTheDocument();
    const currentSummary = screen.getByLabelText("今週の集計");
    expect(within(currentSummary).getByText("3,000円")).toBeInTheDocument();
    expect(within(currentSummary).queryByText("1,000円")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今週のサマリーを見る" })).toHaveAttribute(
      "href",
      "/weeks/2026-06-15",
    );
    expect(screen.getByText("今週の食費")).toBeInTheDocument();
    expect(screen.queryByText("過去の食費")).not.toBeInTheDocument();
  });

  it("過去週から次の週へ進むと1週ずつ今週へ近づき、今週で止まる", async () => {
    const user = userEvent.setup();
    mockWeekSummaryByWeek();

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "前の週へ" }));
    await user.click(screen.getByRole("button", { name: "前の週へ" }));
    expect(screen.getByText("2026年6月1日 - 6月7日")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "次の週へ" }));
    expect(screen.getByText("2026年6月8日 - 6月14日")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "次の週へ" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "次の週へ" }));
    expect(screen.getByText("2026年6月15日 - 6月21日")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "次の週へ" })).toBeDisabled();
  });

  it("過去週から今週へ1操作で戻り、今週では次の週へ進めない", async () => {
    const user = userEvent.setup();
    mockWeekSummaryByWeek();

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "前の週へ" }));
    await user.click(screen.getByRole("button", { name: "前の週へ" }));
    expect(screen.getByText("2026年6月1日 - 6月7日")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "今週へ戻る" }));

    expect(screen.getByText("2026年6月15日 - 6月21日")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "今週の記録" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "次の週へ" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "今週へ戻る" })).not.toBeInTheDocument();
    expect(getWeekSummaryRequestArgs()).toContain("skip");
  });

  it("ユーザーの週開始曜日で作られた週から7日単位でめくる", async () => {
    const user = userEvent.setup();
    useWeekSessionMock.mockReturnValue({
      isLoading: false,
      retrySession: retrySessionMock,
      sessionError: "",
      setWeekSession: vi.fn(),
      weekSession: {
        status: "draft",
        weekEndDate: "2026-06-20",
        weekStartDate: "2026-06-14",
      },
    });
    mockWeekSummary();

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "前の週へ" }));

    expect(screen.getByText("2026年6月7日 - 6月13日")).toBeInTheDocument();
  });

  it("0件の過去週では中性の1行にし、今週の集計導線は畳まない", async () => {
    const user = userEvent.setup();
    mockWeekSummaryByWeek();
    useQueryMock.mockImplementation((...args: unknown[]) => {
      const queryArgs = args[1] as { month?: string; weekStartDate?: string } | "skip" | undefined;
      if (queryArgs === "skip") return undefined;
      const queryName = getFunctionName(args[0] as Parameters<typeof getFunctionName>[0]);
      if (queryName === "receipts/summaries:getLatestRecordDate") {
        return "2026-06-10";
      }
      if (queryArgs?.weekStartDate === "2026-06-08") {
        return {
          byCategory: [],
          count: 0,
          incomeCount: 0,
          prevWeekTotalAmountYen: null,
          receipts: [],
          totalAmountYen: 0,
          totalIncomeYen: 0,
        };
      }
      if (queryArgs?.weekStartDate === "2026-06-15") {
        return {
          byCategory: [],
          count: 1,
          incomeCount: 0,
          prevWeekTotalAmountYen: null,
          receipts: [{ date: "2026-06-15", amountYen: 3000 }],
          totalAmountYen: 3000,
          totalIncomeYen: 0,
        };
      }
      if (queryArgs?.month) {
        return { totalAmountYen: 40_000 };
      }
      return { monthlyBudgetYen: 100_000 };
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "前の週へ" }));

    expect(screen.getByTestId("dashboard-week-overview")).toHaveTextContent(
      "この週は記録がありません",
    );
    expect(screen.getByLabelText("今週の集計")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今週のサマリーを見る" })).toHaveAttribute(
      "href",
      "/weeks/2026-06-15",
    );
  });

  it("今日以前の帯のマスを押すと、日付だけをstateに入れて入力画面を開く", async () => {
    const user = userEvent.setup();
    mockWeekSummary();

    render(
      <MemoryRouter>
        <DashboardPage />
        <LocationProbe />
      </MemoryRouter>,
    );

    const emptyDayButton = screen.getByRole("button", { name: "6月16日（火）に記録する" });
    const todayButton = screen.getByRole("button", { name: "6月17日（水・今日）に記録する" });
    const futureButton = screen.getByRole("button", { name: "6月18日（木）に記録する" });
    expect(emptyDayButton).toBeEnabled();
    expect(todayButton).toBeEnabled();
    expect(futureButton).toBeDisabled();

    await user.click(emptyDayButton);

    const probe = screen.getByTestId("location-probe");
    expect(probe).toHaveAttribute("data-pathname", "/weeks/current/input");
    expect(probe).toHaveAttribute("data-search", "");
    expect(JSON.parse(probe.getAttribute("data-state") ?? "null")).toEqual({
      initialEntryDate: "2026-06-16",
    });
  });

  it("めくった過去週ではその週の日付で入力画面を開く", async () => {
    const user = userEvent.setup();
    mockWeekSummaryByWeek();

    render(
      <MemoryRouter>
        <DashboardPage />
        <LocationProbe />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "前の週へ" }));

    const firstDayButton = screen.getByRole("button", { name: "6月8日（月）に記録する" });
    const lastDayButton = screen.getByRole("button", { name: "6月14日（日）に記録する" });
    expect(firstDayButton).toBeEnabled();
    expect(lastDayButton).toBeEnabled();

    await user.click(firstDayButton);

    const probe = screen.getByTestId("location-probe");
    expect(probe).toHaveAttribute("data-pathname", "/weeks/current/input");
    expect(JSON.parse(probe.getAttribute("data-state") ?? "null")).toEqual({
      initialEntryDate: "2026-06-08",
    });
  });

  it("画面を開いたままJSTの日付が変わると、今日のマスが新しい日付へ移る", async () => {
    mockWeekSummary();

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(getDayButton("6/17")).toHaveAttribute("aria-current", "date");

    todayInJapanState.value = "2026-06-18";
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    expect(getDayButton("6/18")).toHaveAttribute("aria-current", "date");
    expect(getDayCell("6/18")).toHaveTextContent("今日");
    expect(getDayButton("6/17")).not.toHaveAttribute("aria-current");
    expect(getDayCell("6/17")).not.toHaveTextContent("今日");
  });

  it("JSTで週をまたぐと週セッションを取り直す", async () => {
    mockWeekSummary();

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(retrySessionMock).not.toHaveBeenCalled();

    todayInJapanState.value = "2026-06-22";
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    expect(retrySessionMock).toHaveBeenCalledTimes(1);
  });

  it("過去週表示中にJSTの週が進むと、表示週を新しい今週へ戻す", async () => {
    const user = userEvent.setup();
    mockWeekSummary();

    const { rerender } = render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "前の週へ" }));
    expect(screen.getByText("2026年6月8日 - 6月14日")).toBeInTheDocument();

    todayInJapanState.value = "2026-06-22";
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    useWeekSessionMock.mockReturnValue({
      isLoading: false,
      retrySession: retrySessionMock,
      sessionError: "",
      setWeekSession: vi.fn(),
      weekSession: {
        status: "draft",
        weekEndDate: "2026-06-28",
        weekStartDate: "2026-06-22",
      },
    });
    rerender(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("2026年6月22日 - 6月28日")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "今週の記録" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "今週へ戻る" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "次の週へ" })).toBeDisabled();
  });

  it("週の開始曜日に合わせて帯を組み、日ごとの件数と合計に収入を含めない", () => {
    useWeekSessionMock.mockReturnValue({
      isLoading: false,
      retrySession: retrySessionMock,
      sessionError: "",
      setWeekSession: vi.fn(),
      weekSession: {
        status: "draft",
        weekEndDate: "2026-06-20",
        weekStartDate: "2026-06-14",
      },
    });
    mockWeekSummary({
      count: 2,
      incomes: [{ date: "2026-06-14", amountYen: 5000 }],
      receipts: [
        { date: "2026-06-14", amountYen: 700 },
        { date: "2026-06-17", amountYen: 800 },
      ],
      totalAmountYen: 1500,
      totalIncomeYen: 5000,
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    const band = screen.getByRole("list", { name: "今週の記録" });
    const items = within(band).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("日");
    expect(items[0]).toHaveTextContent("6/14");
    expect(items[6]).toHaveTextContent("土");
    expect(items[6]).toHaveTextContent("6/20");
    expect(getDayCell("6/14")).toHaveTextContent("1件");
    expect(getDayCell("6/14")).toHaveTextContent("700円");
    expect(getDayCell("6/14")).not.toHaveTextContent("2件");
    expect(getDayCell("6/14")).not.toHaveTextContent("5,700円");
  });

  it("コンパクト表示では帯に件数だけを出し、主ボタンと集計導線を保つ", () => {
    stubViewportWidth(390);
    mockWeekSummary();

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    const todayCell = getDayCell("6/17");
    expect(todayCell).toHaveTextContent("1件");
    expect(todayCell).not.toHaveTextContent("800円");
    expect(screen.getAllByRole("link", { name: "支出・収入を入力する" })).toHaveLength(1);
    expect(screen.getByText(/集計期間：6\/15（月）〜6\/21（日）/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今週のサマリーを見る" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今月の月次サマリーを見る" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今年の年次サマリーを見る" })).toBeInTheDocument();
  });

  it("支出のない週でも帯を表示し、空の日は記録なしと分かる", () => {
    mockWeekSummary({
      count: 0,
      incomeCount: 0,
      prevWeekTotalAmountYen: null,
      receipts: [],
      totalAmountYen: 0,
      totalIncomeYen: 0,
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    const band = screen.getByRole("list", { name: "今週の記録" });
    const items = within(band).getAllByRole("listitem");
    expect(items).toHaveLength(7);
    for (const item of items) {
      expect(item).toHaveTextContent("記録なし");
    }
  });

  it("記録が0件の週は帯・静かな1行・主ボタンだけにし、空の集計と導線を畳む", () => {
    mockWeekSummary(
      {
        count: 0,
        incomeCount: 0,
        prevWeekTotalAmountYen: null,
        receipts: [],
        totalAmountYen: 0,
        totalIncomeYen: 0,
      },
      "2026-06-10",
    );

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    const band = screen.getByRole("list", { name: "今週の記録" });
    const overview = screen.getByTestId("dashboard-week-overview");
    const inputLink = screen.getByRole("link", { name: "支出・収入を入力する" });
    expect(overview).toHaveTextContent("今週はまだ記録がありません。1件から書けます");
    expect(overview).not.toHaveTextContent("溜まったレシートはまとめて読み取れます");
    expect(band.compareDocumentPosition(overview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      overview.compareDocumentPosition(inputLink) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByText("今週の支出")).not.toBeInTheDocument();
    expect(screen.queryByText("今週の収入")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "今週のサマリーを見る" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "今月の月次サマリーを見る" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "今年の年次サマリーを見る" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "支出カテゴリ" })).not.toBeInTheDocument();
  });

  it("最後の記録が2週以上前の0件の週は、まとめ読み取りできることを1行に添える", () => {
    mockWeekSummary(
      {
        count: 0,
        incomeCount: 0,
        prevWeekTotalAmountYen: null,
        receipts: [],
        totalAmountYen: 0,
        totalIncomeYen: 0,
      },
      "2026-06-03",
    );

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("dashboard-week-overview")).toHaveTextContent(
      "今週はまだ記録がありません。1件から書けます。溜まったレシートはまとめて読み取れます",
    );
  });

  it("収入だけがある週は記録ありとして集計とサマリー導線を畳まない", () => {
    mockWeekSummary({
      count: 0,
      incomeCount: 1,
      incomes: [{ date: "2026-06-16", amountYen: 5000 }],
      prevWeekTotalAmountYen: null,
      receipts: [],
      totalAmountYen: 0,
      totalIncomeYen: 5000,
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("今週の支出")).toBeInTheDocument();
    expect(screen.getByText("今週の収入")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今週のサマリーを見る" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "支出カテゴリ" })).toBeInTheDocument();
  });

  it("サマリー取得後に主要セクションを表示する", () => {
    mockWeekSummary();

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    const band = screen.getByRole("list", { name: "今週の記録" });
    const overview = screen.getByTestId("dashboard-week-overview");
    const inputLink = screen.getByRole("link", { name: "支出・収入を入力する" });
    expect(screen.getByRole("heading", { name: "今週のダッシュボード" })).toBeInTheDocument();
    expect(band).toBeInTheDocument();
    expect(overview).toHaveTextContent("先週と同じくらい");
    expect(band.compareDocumentPosition(overview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      overview.compareDocumentPosition(inputLink) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByTestId("week-comparison-chart")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "支出カテゴリ" })).toBeInTheDocument();
    expect(inputLink).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今週のサマリーを見る" })).toHaveAttribute(
      "href",
      "/weeks/2026-06-15",
    );
    expect(screen.getByRole("link", { name: "今月の月次サマリーを見る" })).toHaveAttribute(
      "href",
      "/months/2026-06",
    );
    expect(screen.getAllByRole("link", { name: "今月の月次サマリーを見る" })).toHaveLength(1);
    expect(screen.getByLabelText("月予算の状況")).toHaveTextContent(
      "月予算の残りは 60,000円 です（40% 使用）",
    );
    expect(screen.getByRole("link", { name: "今年の年次サマリーを見る" })).toHaveAttribute(
      "href",
      "/years/2026",
    );
    const inputPanel = document.querySelector(".dashboard-input-panel");
    const summaryPanel = document.querySelector(".dashboard-summary-panel");
    expect(inputPanel?.closest(".MuiPaper-root")).toBeNull();
    expect(inputPanel?.querySelector(".MuiPaper-root")).toBeNull();
    expect(summaryPanel?.closest(".MuiPaper-root")).toBeNull();
    expect(summaryPanel?.querySelector(".MuiPaper-root")).toBeNull();
  });

  it("前週との差が500円超かつ10%超のときは、差額を添えた概況文を帯の下に表示する", () => {
    mockWeekSummary({
      prevWeekTotalAmountYen: 1000,
      totalAmountYen: 2500,
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("dashboard-week-overview")).toHaveTextContent(
      "先週より 1,500円 多め",
    );
  });

  it("週の状態がcompletedでも主ボタンは入力導線のまま週次サマリー導線も表示する", () => {
    stubViewportWidth(390);
    mockWeekSummary();
    useWeekSessionMock.mockReturnValue({
      isLoading: false,
      retrySession: retrySessionMock,
      sessionError: "",
      setWeekSession: vi.fn(),
      weekSession: {
        status: "completed",
        weekEndDate: "2026-06-21",
        weekStartDate: "2026-06-15",
      },
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "支出・収入を入力する" })).toHaveAttribute(
      "href",
      "/weeks/current/input",
    );
    expect(screen.getByRole("link", { name: "今週のサマリーを見る" })).toHaveAttribute(
      "href",
      "/weeks/2026-06-15",
    );
    expect(screen.getByRole("link", { name: "今月の月次サマリーを見る" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "今年の年次サマリーを見る" })).toBeInTheDocument();
  });

  it("サマリー取得に失敗しても見出しを残してセクション内エラーと再試行を表示する", async () => {
    const user = userEvent.setup();
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    useQueryMock.mockImplementation((...args: unknown[]) => {
      const queryArgs = args[1] as { weekStartDate?: string } | "skip" | undefined;
      if (queryArgs === "skip") return undefined;
      const queryName = getFunctionName(args[0] as Parameters<typeof getFunctionName>[0]);
      if (queryName === "receipts/summaries:getWeekSummaryWithCategories") {
        throw new Error("summary failure");
      }
      return undefined;
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "今週のダッシュボード" })).toBeInTheDocument();
    expect(screen.getByText("今週のサマリーを読み込めませんでした。")).toBeInTheDocument();
    const retryButton = screen.getByRole("button", { name: "再試行" });

    useQueryMock.mockReset();
    mockWeekSummary({ count: 0, prevWeekTotalAmountYen: null, receipts: [], totalAmountYen: 0 });
    await user.click(retryButton);

    expect(screen.queryByText("今週のサマリーを読み込めませんでした。")).not.toBeInTheDocument();
    consoleErrorSpy.mockRestore();
  });

  it("サマリー読み込み中でもセッションの画面枠と帯の日付を表示する", () => {
    useQueryMock.mockReturnValue(undefined);

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "今週のダッシュボード" })).toBeInTheDocument();
    expect(screen.queryByTestId("loading")).not.toBeInTheDocument();
    const band = screen.getByRole("list", { name: "今週の記録を読み込み中" });
    expect(within(band).getAllByRole("listitem")).toHaveLength(7);
    expect(band).toHaveTextContent("6/15");
    expect(band).not.toHaveTextContent("—");
  });
});
