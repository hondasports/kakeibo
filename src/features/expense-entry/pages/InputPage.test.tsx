import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TEST_VIEWPORT_WIDTH, stubViewportWidth } from "../../../test/viewport";
import { InputPage } from "./InputPage";

const useQueryMock = vi.fn();
const useInputPageWeekMock = vi.fn();
const retrySessionMock = vi.fn();
const weekNavigatorPropsMock = vi.fn();
const weekWeatherBandPropsMock = vi.fn();
const expenseEntryFormPropsMock = vi.fn();

vi.mock("../../../../convex/_generated/api", () => ({
  api: {
    categories: { queries: { listActive: "categories.queries.listActive" } },
    receipts: {
      summaries: {
        getWeekSummaryWithCategories: "receipts.summaries.getWeekSummaryWithCategories",
      },
    },
  },
}));

vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
}));

vi.mock("../hooks/useInputPageWeek", () => ({
  useInputPageWeek: () => useInputPageWeekMock(),
}));

vi.mock("../../week", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../week")>();
  return {
    ...actual,
    useJapanToday: () => "2026-06-18",
    WeekNavigator: (props: Record<string, unknown>) => {
      weekNavigatorPropsMock(props);
      return <div data-testid="week-navigator" />;
    },
    WeekWeatherBand: (props: Record<string, unknown>) => {
      weekWeatherBandPropsMock(props);
      return <div data-testid="week-weather-band" />;
    },
  };
});

vi.mock("../components/RecurringDueSection", () => ({
  RecurringDueSection: () => null,
}));

vi.mock("../components/ExpenseEntryForm", () => ({
  ExpenseEntryForm: (props: Record<string, unknown>) => {
    expenseEntryFormPropsMock(props);
    return <div data-testid="expense-entry-form" />;
  },
}));

vi.mock("../../ui", () => ({
  SuzumemoLoadingState: () => <div data-testid="loading" />,
}));

const defaultWeek = {
  weekStartDate: "2026-06-15",
  weekEndDate: "2026-06-21",
  weekSession: { weekStartDate: "2026-06-15", weekEndDate: "2026-06-21", status: "draft" },
  sessionError: "",
  isLoading: false,
  isCurrentWeek: true,
  goToPreviousWeek: vi.fn(),
  goToNextWeek: vi.fn(),
  retrySession: retrySessionMock,
};

const category = { _id: "cat1", name: "食費", color: "#2563eb" };

type WeekSummaryFixture = {
  receipts: Array<{ date: string; amountYen: number }>;
};

function mockQueryResults({
  categories,
  weekSummary,
}: {
  categories: unknown;
  weekSummary: WeekSummaryFixture | undefined;
}) {
  useQueryMock.mockImplementation((query: unknown) =>
    query === "categories.queries.listActive" ? categories : weekSummary,
  );
}

function renderInputPage() {
  return render(
    <MemoryRouter>
      <InputPage />
    </MemoryRouter>,
  );
}

function expectInDocumentOrder(earlier: Element, later: Element) {
  expect(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
}

type ExpenseEntryFormCapturedProps = {
  todayDate?: string;
  onDateChange?: (date: string) => void;
  onEditStart?: () => void;
  onSaved?: (saved: { date: string }) => void;
  onUndoSuccess?: () => void;
};

function latestExpenseEntryFormProps(): ExpenseEntryFormCapturedProps {
  const calls = expenseEntryFormPropsMock.mock.calls;
  return (calls[calls.length - 1]?.[0] ?? {}) as ExpenseEntryFormCapturedProps;
}

type WeekWeatherBandCapturedProps = {
  days?: Array<{ isoDate: string; expenseCount: number; expenseTotalYen: number }>;
  inputDate?: string | null;
  markedDate?: string | null;
  showTotals?: boolean;
};

function latestWeekWeatherBandProps(): WeekWeatherBandCapturedProps {
  const calls = weekWeatherBandPropsMock.mock.calls;
  return (calls[calls.length - 1]?.[0] ?? {}) as WeekWeatherBandCapturedProps;
}

describe("InputPage", () => {
  beforeEach(() => {
    stubViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH);
    useQueryMock.mockReset();
    useInputPageWeekMock.mockReset();
    retrySessionMock.mockReset();
    weekNavigatorPropsMock.mockReset();
    weekWeatherBandPropsMock.mockReset();
    expenseEntryFormPropsMock.mockReset();
    useInputPageWeekMock.mockReturnValue(defaultWeek);
    mockQueryResults({ categories: [], weekSummary: undefined });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("週集計の読み込み中は帯を0件で表示しない", () => {
    renderInputPage();

    expect(screen.queryByTestId("week-weather-band")).not.toBeInTheDocument();
    expect(screen.getByLabelText("今週の記録を読み込み中")).toBeInTheDocument();
  });

  it("週の支出を7日の帯へ集計し、PCでは合計も表示する", () => {
    mockQueryResults({
      categories: [category],
      weekSummary: {
        receipts: [
          { date: "2026-06-15", amountYen: 1280 },
          { date: "2026-06-15", amountYen: 420 },
          { date: "2026-06-18", amountYen: 98_000 },
        ],
      },
    });

    renderInputPage();

    expect(useQueryMock).toHaveBeenCalledWith("receipts.summaries.getWeekSummaryWithCategories", {
      weekStartDate: "2026-06-15",
    });
    expect(screen.getByTestId("week-weather-band")).toBeInTheDocument();
    expectInDocumentOrder(
      screen.getByTestId("week-navigator"),
      screen.getByTestId("week-weather-band"),
    );
    expectInDocumentOrder(
      screen.getByTestId("week-weather-band"),
      screen.getByTestId("expense-entry-form"),
    );
    const bandProps = latestWeekWeatherBandProps();
    expect(bandProps.days).toHaveLength(7);
    expect(bandProps.days?.[0]).toMatchObject({
      isoDate: "2026-06-15",
      expenseCount: 2,
      expenseTotalYen: 1700,
    });
    expect(bandProps.days?.[3]).toMatchObject({
      isoDate: "2026-06-18",
      expenseCount: 1,
      expenseTotalYen: 98_000,
    });
    expect(bandProps.showTotals).toBe(true);
  });

  it("フォームの入力対象日・保存・次の入力開始・Undoを帯の状態へ反映する", () => {
    mockQueryResults({
      categories: [category],
      weekSummary: { receipts: [] },
    });

    renderInputPage();

    const formProps = latestExpenseEntryFormProps();
    act(() => formProps.onDateChange?.("2026-06-17"));
    expect(latestWeekWeatherBandProps().inputDate).toBe("2026-06-17");

    act(() => formProps.onSaved?.({ date: "2026-06-17" }));
    expect(latestWeekWeatherBandProps().markedDate).toBe("2026-06-17");

    act(() => formProps.onEditStart?.());
    expect(latestWeekWeatherBandProps().markedDate).toBeNull();

    act(() => formProps.onSaved?.({ date: "2026-06-17" }));
    act(() => formProps.onUndoSuccess?.());
    expect(latestWeekWeatherBandProps().markedDate).toBeNull();
  });

  it("セッション読込エラー時はAlertと再試行ボタンを表示し、再試行を実行できる", async () => {
    const user = userEvent.setup();
    mockQueryResults({ categories: [], weekSummary: undefined });
    useInputPageWeekMock.mockReturnValue({
      ...defaultWeek,
      weekSession: null,
      sessionError: "週次セッションの読み込みに失敗しました。もう一度お試しください。",
    });

    renderInputPage();

    expect(
      screen.getByText("週次セッションの読み込みに失敗しました。もう一度お試しください。"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "再試行" }));

    expect(retrySessionMock).toHaveBeenCalledOnce();
  });

  it("カテゴリ読込中はフォームの代わりにローディングを表示する", () => {
    mockQueryResults({ categories: undefined, weekSummary: undefined });

    renderInputPage();

    expect(screen.getByTestId("loading")).toBeInTheDocument();
    expect(screen.queryByTestId("expense-entry-form")).not.toBeInTheDocument();
    expect(screen.getByTestId("week-navigator")).toBeInTheDocument();
  });

  it("カテゴリが0件と確定したら空状態を表示しフォーム（収入入力）も出す", () => {
    mockQueryResults({ categories: [], weekSummary: undefined });

    renderInputPage();

    expect(screen.getByText(/カテゴリがまだ登録されていません/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "カテゴリ設定を開く" })).toHaveAttribute(
      "href",
      "/settings",
    );
    expect(screen.getByTestId("expense-entry-form")).toBeInTheDocument();
    expect(screen.queryByTestId("loading")).not.toBeInTheDocument();
  });

  it("カテゴリが読み込めたらフォームを表示する", () => {
    mockQueryResults({ categories: [category], weekSummary: undefined });

    renderInputPage();

    expect(screen.getByTestId("expense-entry-form")).toBeInTheDocument();
  });

  it("useJapanTodayの今日をフォームへ渡す", () => {
    mockQueryResults({ categories: [category], weekSummary: undefined });

    renderInputPage();

    expect(latestExpenseEntryFormProps().todayDate).toBe("2026-06-18");
  });

  it("SPでは週ナビゲーターを1行に収まるコンパクト表示にし、帯は件数だけ表示する", () => {
    stubViewportWidth(390);
    mockQueryResults({
      categories: [category],
      weekSummary: { receipts: [] },
    });

    renderInputPage();

    expect(weekNavigatorPropsMock).toHaveBeenCalledWith(
      expect.objectContaining({ compactOnMobile: true }),
    );
    expect(latestWeekWeatherBandProps().showTotals).toBe(false);
  });

  it("PCでは週ナビゲーターをコンパクトにしない", () => {
    stubViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH);
    mockQueryResults({ categories: [category], weekSummary: undefined });

    renderInputPage();

    expect(weekNavigatorPropsMock).toHaveBeenCalledWith(
      expect.objectContaining({ compactOnMobile: false }),
    );
  });
});
