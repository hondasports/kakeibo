import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { DEFAULT_TEST_VIEWPORT_WIDTH, stubViewportWidth } from "../../../test/viewport";
import type { ExpenseEntryPrefill } from "../types/prefill";
import { InputPage } from "./InputPage";

const useQueryMock = vi.fn();
const useInputPageWeekMock = vi.fn();
const retrySessionMock = vi.fn();
const expenseEntryFormPropsMock = vi.fn();

vi.mock("../../../../convex/_generated/api", () => ({
  api: {
    categories: { queries: { listActive: "categories.queries.listActive" } },
    groups: { queries: { listMyGroups: "groups.queries.listMyGroups" } },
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
  useInputPageWeek: (...args: unknown[]) => useInputPageWeekMock(...args),
}));

// 週ナビゲーターと週間天気の帯は本物を描画し、ページが渡す値を画面の表示で確かめる。今日だけ固定する。
vi.mock("../../week", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../week")>();
  return { ...actual, useJapanToday: () => "2026-06-18" };
});

// 定期の支出とフォームは Convex の query・mutation を自分で呼ぶため、それぞれのテスト
// （RecurringDueSection.test.tsx・ExpenseEntryForm.*.test.tsx）で確かめる。ここではページが
// フォームへ渡す値と、フォームからの通知で帯が変わることだけを見る。
vi.mock("../components/RecurringDueSection", () => ({
  RecurringDueSection: () => null,
}));

vi.mock("../components/ExpenseEntryForm", () => ({
  ExpenseEntryForm: (props: Record<string, unknown>) => {
    expenseEntryFormPropsMock(props);
    return <div data-testid="expense-entry-form" />;
  },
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

const singleGroup = [
  {
    _id: "group-active",
    clerkOrganizationId: "org-active",
    createdAt: 1,
    isActive: true,
    name: "山田家",
    role: "owner",
  },
];
const multipleGroups = [
  ...singleGroup,
  {
    _id: "group-inactive",
    clerkOrganizationId: "org-inactive",
    createdAt: 2,
    isActive: false,
    name: "佐藤家",
    role: "member",
  },
];

function mockQueryResults({
  categories,
  weekSummary,
  groups,
}: {
  categories: unknown;
  weekSummary: WeekSummaryFixture | undefined;
  groups?: unknown;
}) {
  useQueryMock.mockImplementation((query: unknown) => {
    if (query === "categories.queries.listActive") return categories;
    if (query === "groups.queries.listMyGroups") return groups;
    return weekSummary;
  });
}

function renderInputPage(prefill?: ExpenseEntryPrefill, initialEntryDate?: string) {
  const state =
    prefill || initialEntryDate
      ? {
          ...(prefill ? { prefill } : {}),
          ...(initialEntryDate ? { initialEntryDate } : {}),
        }
      : null;
  return renderWithProviders(
    <MemoryRouter initialEntries={[{ pathname: "/weeks/current/input", state }]}>
      <InputPage />
    </MemoryRouter>,
  );
}

function getBand() {
  return screen.getByRole("list", { name: "今週の記録" });
}

function getBandDay(isoDate: string) {
  const [, month, day] = isoDate.split("-").map(Number);
  const cell = within(getBand())
    .getAllByRole("listitem")
    .find((item) => item.textContent?.includes(`${month}/${day}`));
  if (!cell) throw new Error(`${isoDate} のマスがありません`);
  return cell;
}

function expectInDocumentOrder(earlier: Element, later: Element) {
  expect(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
}

type ExpenseEntryFormCapturedProps = {
  initialEntryDate?: string;
  initialPrefill?: ExpenseEntryPrefill;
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

describe("InputPage", () => {
  beforeEach(() => {
    stubViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH);
    useQueryMock.mockReset();
    useInputPageWeekMock.mockReset();
    retrySessionMock.mockReset();
    expenseEntryFormPropsMock.mockReset();
    useInputPageWeekMock.mockReturnValue(defaultWeek);
    mockQueryResults({ categories: [], weekSummary: undefined });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("週集計の読み込み中は帯の枠と日付を出し、0件には見せない", () => {
    renderInputPage();

    const band = screen.getByRole("list", { name: "今週の記録を読み込み中" });
    expect(within(band).getAllByRole("listitem")).toHaveLength(7);
    expect(band).toHaveTextContent("6/15");
    expect(band).not.toHaveTextContent("—");
    expect(band).not.toHaveTextContent("0件");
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
    const band = getBand();
    expectInDocumentOrder(screen.getByRole("button", { name: "前の週へ" }), band);
    expectInDocumentOrder(band, screen.getByTestId("expense-entry-form"));
    expect(within(band).getAllByRole("listitem")).toHaveLength(7);
    expect(getBandDay("2026-06-15")).toHaveTextContent("2件");
    expect(getBandDay("2026-06-15")).toHaveTextContent("1,700円");
    expect(getBandDay("2026-06-18")).toHaveTextContent("1件");
    expect(getBandDay("2026-06-18")).toHaveTextContent("98,000円");
    expect(getBandDay("2026-06-16")).toHaveTextContent("記録なし");
  });

  it("フォームの入力対象日・保存・次の入力開始・Undoを帯の状態へ反映する", () => {
    mockQueryResults({
      categories: [category],
      weekSummary: { receipts: [] },
    });

    renderInputPage();

    const formProps = latestExpenseEntryFormProps();
    act(() => formProps.onDateChange?.("2026-06-17"));
    expect(getBandDay("2026-06-17")).toHaveAttribute("data-input-target", "true");
    expect(getBandDay("2026-06-18")).not.toHaveAttribute("data-input-target");

    act(() => formProps.onSaved?.({ date: "2026-06-17" }));
    expect(getBandDay("2026-06-17")).toHaveTextContent("✓ 保存");

    act(() => formProps.onEditStart?.());
    expect(getBand()).not.toHaveTextContent("✓ 保存");

    act(() => formProps.onSaved?.({ date: "2026-06-17" }));
    act(() => formProps.onUndoSuccess?.());
    expect(getBand()).not.toHaveTextContent("✓ 保存");
  });

  it("履歴から複写した内容を、カテゴリと週の準備ができたフォームへ渡す", () => {
    const prefill = { title: "スーパー北浜", amountYen: 4280, categoryId: "cat1" };
    mockQueryResults({ categories: [category], weekSummary: { receipts: [] } });

    renderInputPage(prefill);

    expect(expenseEntryFormPropsMock).toHaveBeenCalledWith(
      expect.objectContaining({ initialPrefill: prefill }),
    );
  });

  it("location state の初期日付だけをフォームへ渡す", () => {
    mockQueryResults({ categories: [category], weekSummary: { receipts: [] } });

    renderInputPage(undefined, "2026-06-16");

    expect(useInputPageWeekMock).toHaveBeenCalledWith({ initialEntryDate: "2026-06-16" });
    expect(expenseEntryFormPropsMock).toHaveBeenCalledWith(
      expect.objectContaining({ initialEntryDate: "2026-06-16" }),
    );
    expect(latestExpenseEntryFormProps().initialEntryDate).toBeUndefined();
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

    expect(screen.getByRole("status", { name: "カテゴリを読み込み中" })).toBeInTheDocument();
    expect(screen.queryByTestId("expense-entry-form")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "前の週へ" })).toBeInTheDocument();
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
    expect(screen.queryByRole("status", { name: "カテゴリを読み込み中" })).not.toBeInTheDocument();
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
      weekSummary: { receipts: [{ date: "2026-06-15", amountYen: 1280 }] },
    });

    renderInputPage();

    expect(document.querySelector(".week-navigator")).toHaveClass("week-navigator--compact");
    expect(getBandDay("2026-06-15")).toHaveTextContent("1件");
    expect(getBandDay("2026-06-15")).not.toHaveTextContent("1,280円");
  });

  it("PCでは週ナビゲーターをコンパクトにしない", () => {
    stubViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH);
    mockQueryResults({ categories: [category], weekSummary: undefined });

    renderInputPage();

    expect(document.querySelector(".week-navigator")).not.toHaveClass("week-navigator--compact");
  });

  it("SPで複数グループなら入力画面の先頭にactiveな家計簿名の切替リンクを表示する", () => {
    stubViewportWidth(390);
    mockQueryResults({
      categories: [category],
      weekSummary: { receipts: [] },
      groups: multipleGroups,
    });

    renderInputPage();

    const link = screen.getByRole("link", { name: "家計簿：山田家を切り替える" });
    expect(link).toHaveAttribute("href", "/group/select");
    expect(screen.queryByText(/佐藤家/)).not.toBeInTheDocument();
    expectInDocumentOrder(link, screen.getByRole("button", { name: "前の週へ" }));
  });

  it("SPでも1グループだけなら家計簿名の切替リンクを表示しない", () => {
    stubViewportWidth(390);
    mockQueryResults({
      categories: [category],
      weekSummary: { receipts: [] },
      groups: singleGroup,
    });

    renderInputPage();

    expect(screen.queryByRole("link", { name: /家計簿：/ })).not.toBeInTheDocument();
  });

  it("PCでは入力画面本文に家計簿名の切替リンクを表示しない", () => {
    stubViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH);
    mockQueryResults({
      categories: [category],
      weekSummary: { receipts: [] },
      groups: multipleGroups,
    });

    renderInputPage();

    expect(screen.queryByRole("link", { name: /家計簿：/ })).not.toBeInTheDocument();
  });
});
