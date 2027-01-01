import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { DEFAULT_TEST_VIEWPORT_WIDTH, stubViewportWidth } from "../../../test/viewport";
import { apiMockWith } from "../../../test/apiMock";
import { SummaryPage } from "./SummaryPage";

const useQueryMock = vi.fn();
const useQueryExperimentalMock = vi.fn();
const mutationMock = vi.fn();
const useMutationMock = vi.fn(() => mutationMock);
const navigateMock = vi.fn();
const useParamsMock = vi.fn(() => ({ weekStartDate: "2026-06-15" }));
vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
  useQuery_experimental: (...args: unknown[]) => useQueryExperimentalMock(...args),
  useMutation: () => useMutationMock(),
}));

vi.mock("../../../../convex/_generated/api", () => ({
  api: apiMockWith({
    "users.queries.getUserProfile": "get-user-profile",
    "receipts.summaries.getWeekSummaryWithCategories": "get-week-summary",
    "receipts.summaries.getFourWeeksSummary": "get-four-weeks-summary",
    "receipts.summaries.getLatestRecordDate": "get-latest-record-date",
  }),
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useParams: () => useParamsMock(),
  };
});

describe("SummaryPage", () => {
  const summaryResult = {
    count: 2,
    totalAmountYen: 300,
    totalIncomeYen: 0,
    incomeCount: 0,
    byCategory: [],
    prevWeekTotalAmountYen: null,
    receipts: [
      {
        _id: "expense-1",
        amountYen: 100,
        categoryColor: "#AAB7C4",
        categoryId: "cat-food",
        categoryName: "食費",
        date: "2026-06-15",
        recordType: "expenseEntry" as const,
        shopName: "スーパー北浜",
      },
      {
        _id: "receipt-1",
        amountYen: 200,
        categoryColor: "#AAB7C4",
        categoryId: "cat-food",
        categoryName: "食費",
        date: "2026-06-15",
        recordType: "receipt" as const,
        shopName: "コンビニ南",
      },
    ],
    incomes: [],
    weeks: [],
  };

  const emptySummaryResult = {
    ...summaryResult,
    count: 0,
    totalAmountYen: 0,
    totalIncomeYen: 0,
    incomeCount: 0,
    byCategory: [],
    receipts: [],
    incomes: [],
  };

  function renderSummaryPage() {
    renderWithProviders(
      <MemoryRouter initialEntries={["/weeks/2026-06-15"]}>
        <SummaryPage />
      </MemoryRouter>,
    );
  }

  function mockEmptySummary(latestRecordDate: string | null | undefined) {
    useQueryMock.mockImplementation((reference: string, args: unknown) => {
      if (args === "skip") return undefined;
      return reference === "get-latest-record-date" ? latestRecordDate : emptySummaryResult;
    });
  }

  function mockWeeklySummary(result: unknown) {
    useQueryMock.mockImplementation((reference: string, args: unknown) => {
      if (args === "skip") return undefined;
      return reference === "get-latest-record-date" ? null : result;
    });
  }

  beforeEach(() => {
    stubViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH);
    useParamsMock.mockReturnValue({ weekStartDate: "2026-06-15" });
    useQueryMock.mockReset();
    useQueryMock.mockImplementation((reference: string, args: unknown) => {
      if (args === "skip") return undefined;
      return reference === "get-latest-record-date" ? null : summaryResult;
    });
    useQueryExperimentalMock.mockReset();
    useQueryExperimentalMock.mockImplementation((options: { query: unknown; args: unknown }) => {
      if (options.query === "get-user-profile") {
        return { status: "success", data: { weeklyStartDay: 1 } };
      }
      if (options.args && typeof options.args === "object" && "weekStartDate" in options.args) {
        return { status: "success", data: { weeks: [] } };
      }
      return {
        status: "success",
        data: [
          { _id: "cat-food", name: "食費", color: "#f97316" },
          { _id: "cat-daily", name: "日用品", color: "#22c55e" },
        ],
      };
    });
    useMutationMock.mockClear();
    mutationMock.mockReset().mockResolvedValue(undefined);
    navigateMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("前週差を表示し、カテゴリと支出一覧は表示週の明細に限定する", () => {
    const currentReceipt = { ...summaryResult.receipts[0], amountYen: 6280 };
    mockWeeklySummary({
      ...summaryResult,
      count: 1,
      totalAmountYen: 6280,
      prevWeekTotalAmountYen: 7000,
      byCategory: [
        {
          categoryId: currentReceipt.categoryId,
          categoryName: currentReceipt.categoryName,
          categoryColor: currentReceipt.categoryColor,
          count: 1,
          totalAmountYen: 6280,
        },
      ],
      receipts: [currentReceipt],
    });
    const originalQuery = useQueryExperimentalMock.getMockImplementation();
    useQueryExperimentalMock.mockImplementation((options: { query: unknown; args: unknown }) => {
      if (options.args && typeof options.args === "object" && "weekStartDate" in options.args) {
        return {
          status: "success",
          data: {
            weeks: [
              { weekStartDate: "2026-06-08", totalAmountYen: 7000 },
              { weekStartDate: "2026-06-15", totalAmountYen: 6280 },
            ],
          },
        };
      }
      return originalQuery?.(options);
    });

    renderSummaryPage();

    expect(useQueryMock).toHaveBeenCalledWith("get-week-summary", { weekStartDate: "2026-06-15" });
    expect(useQueryExperimentalMock).toHaveBeenCalledWith(
      expect.objectContaining({
        query: "get-four-weeks-summary",
        args: { weekStartDate: "2026-06-15" },
      }),
    );
    expect(screen.getByLabelText("前週差")).toHaveTextContent("−720円");
    const categories = screen.getByTestId("weekly-category-breakdown");
    const receipts = screen.getByLabelText("週次サマリーの支出一覧");
    for (const section of [categories, receipts]) {
      expect(section).toHaveTextContent("6,280");
      expect(section).not.toHaveTextContent("7,000");
    }
  });

  it("記録がある週では最後に記録した日のクエリをskipし、空状態を表示しない", () => {
    renderSummaryPage();

    expect(useQueryMock).toHaveBeenCalledWith("get-latest-record-date", "skip");
    expect(screen.queryByTestId("weekly-empty-record-notice")).not.toBeInTheDocument();
    expect(screen.getByTestId("weekly-category-breakdown")).toBeInTheDocument();
  });

  it("0件の週ではユーザーの週開始曜日で最後に記録した週へリンクする", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-17T03:00:00Z"));
    useParamsMock.mockReturnValue({ weekStartDate: "2026-06-10" });
    mockEmptySummary("2026-05-21");
    const originalQuery = useQueryExperimentalMock.getMockImplementation();
    useQueryExperimentalMock.mockImplementation((options: { query: unknown; args: unknown }) => {
      if (options.query === "get-user-profile") {
        return { status: "success", data: { weeklyStartDay: 3 } };
      }
      return originalQuery?.(options);
    });

    try {
      renderSummaryPage();

      expect(useQueryMock).toHaveBeenCalledWith("get-latest-record-date", {});
      expect(screen.getByTestId("weekly-empty-record-notice")).toHaveTextContent(
        "この週は記録がありません",
      );
      expect(screen.getByRole("link", { name: "最後に記録した週を見る" })).toHaveAttribute(
        "href",
        "/weeks/2026-05-20",
      );
      expect(screen.queryByLabelText("合計支出")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("今週が0件なら最後に記録した週へはリンクせず入力リンクだけを表示する", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-17T03:00:00Z"));
    mockEmptySummary("2026-05-21");

    try {
      renderSummaryPage();

      expect(useQueryMock).toHaveBeenCalledWith("get-latest-record-date", "skip");
      expect(
        screen.queryByRole("link", { name: "最後に記録した週を見る" }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "今週の1件を書く" })).toHaveAttribute(
        "href",
        "/weeks/current/input",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("0件の週で最後に記録した日を取得中は空状態をSkeletonで表示する", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-17T03:00:00Z"));
    useParamsMock.mockReturnValue({ weekStartDate: "2026-06-08" });
    mockEmptySummary(undefined);

    try {
      renderSummaryPage();

      expect(screen.getByTestId("weekly-empty-record-notice-loading")).toBeInTheDocument();
      expect(screen.queryByText("この週は記録がありません")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("振り返りとセッション完了のUIを表示しない", () => {
    renderSummaryPage();

    expect(screen.getByRole("navigation", { name: "履歴メニュー" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "週次振り返り" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "セッションを完了" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("振り返りメモ")).not.toBeInTheDocument();
  });

  it("週間天気の帯からその日の最初の支出行へキーボードで移る", async () => {
    const user = userEvent.setup();
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;

    try {
      renderSummaryPage();

      const band = screen.getByRole("list", { name: "今週の記録" });
      expect(within(band).getByText("2件")).toBeInTheDocument();
      expect(within(band).getByText("300円")).toBeInTheDocument();

      const dayButton = screen.getByRole("button", {
        name: "6月15日（月）の支出2件、合計300円へ移動",
      });
      dayButton.focus();
      await user.keyboard("{Enter}");

      const firstDayRow = screen
        .getAllByTestId("receipt-row")
        .find((row) => row.textContent?.includes("コンビニ南"));
      expect(firstDayRow).toBeDefined();
      await waitFor(() => expect(firstDayRow).toHaveFocus());
      expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
    } finally {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("prefers-reduced-motionのときは支出行へのスクロールをアニメーションしない", async () => {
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

    try {
      renderSummaryPage();
      await user.click(
        screen.getByRole("button", { name: "6月15日（月）の支出2件、合計300円へ移動" }),
      );

      await waitFor(() =>
        expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "center" }),
      );
    } finally {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("表示中の週の履歴メニューから月次・年次サマリーへ進める", () => {
    renderSummaryPage();

    expect(screen.getByRole("link", { name: "月次サマリー" })).toHaveAttribute(
      "href",
      "/months/2026-06",
    );
    expect(screen.getByRole("link", { name: "2026年の年次サマリーを見る" })).toHaveAttribute(
      "href",
      "/years/2026",
    );
  });

  it("月またぎ週は週開始日の月へのリンクを表示する", () => {
    useParamsMock.mockReturnValue({ weekStartDate: "2026-04-27" });

    renderSummaryPage();

    expect(screen.getByRole("link", { name: "月次サマリー" })).toHaveAttribute(
      "href",
      "/months/2026-04",
    );
  });

  it("週開始曜日で正規化された週の月へのリンクを表示する", () => {
    useParamsMock.mockReturnValue({ weekStartDate: "2026-05-03" });

    renderSummaryPage();

    expect(screen.getByRole("link", { name: "月次サマリー" })).toHaveAttribute(
      "href",
      "/months/2026-04",
    );
  });

  it("読み込み中はローディング状態を表示する", () => {
    useQueryMock.mockReset().mockReturnValue(undefined);

    renderSummaryPage();

    expect(screen.getByRole("navigation", { name: "履歴メニュー" })).toBeInTheDocument();
    expect(screen.getByText("週次サマリーを読み込んでいます…")).toBeInTheDocument();
  });

  it("週次サマリーの取得に失敗した場合はエラーを表示する", () => {
    useQueryMock.mockReset().mockImplementation((_reference: string, args: unknown) => {
      if (args === "skip") return undefined;
      return null;
    });

    renderSummaryPage();

    expect(screen.getByRole("navigation", { name: "履歴メニュー" })).toBeInTheDocument();
    expect(screen.getByText("週次サマリーの読み込みに失敗しました。")).toBeInTheDocument();
  });

  it("不正な週URLは現在週へ正規化して遷移する", () => {
    useParamsMock.mockReturnValue({ weekStartDate: "invalid" });

    renderSummaryPage();

    expect(navigateMock).toHaveBeenCalledWith(
      expect.stringMatching(/^\/weeks\/\d{4}-\d{2}-\d{2}$/),
      {
        replace: true,
      },
    );
  });

  it("未来週URLは現在週へ正規化する", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-17T03:00:00Z"));
    try {
      useParamsMock.mockReturnValue({ weekStartDate: "2999-01-04" });
      renderSummaryPage();
      expect(navigateMock).toHaveBeenCalledWith("/weeks/2026-06-15", { replace: true });
      expect(screen.getByRole("button", { name: "次の週へ" })).toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("週ナビゲーションから前後の週へ遷移する", () => {
    renderSummaryPage();

    fireEvent.click(screen.getByRole("button", { name: "前の週へ" }));
    fireEvent.click(screen.getByRole("button", { name: "次の週へ" }));

    expect(navigateMock).toHaveBeenCalledWith("/weeks/2026-06-08");
    expect(navigateMock).toHaveBeenCalledWith("/weeks/2026-06-22");
  });

  it("削除対象がない状態で確定しても何もしない", async () => {
    renderSummaryPage();

    fireEvent.click(screen.getByRole("button", { name: /コンビニ南.*のその他の操作/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /コンビニ南.*削除/ }));
    const deleteDialog = screen.getByRole("dialog");
    fireEvent.click(within(deleteDialog).getByRole("button", { name: "キャンセル" }));
    fireEvent.click(within(deleteDialog).getByRole("button", { name: "削除する" }));

    expect(mutationMock).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("収入の編集・削除操作を共通ハンドラへつなぐ", async () => {
    mockWeeklySummary({
      ...summaryResult,
      incomeCount: 1,
      incomes: [
        {
          _id: "income-1",
          amountYen: 300000,
          bankName: "三井銀行",
          date: "2026-06-15",
          recordType: "expenseEntry" as const,
          type: "income" as const,
        },
      ],
    });

    renderSummaryPage();

    fireEvent.click(screen.getByRole("button", { name: /三井銀行.*編集/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mutationMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /三井銀行.*のその他の操作/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /三井銀行.*削除/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("編集保存とexpenseEntry・receiptの削除成功を処理する", async () => {
    renderSummaryPage();

    fireEvent.click(screen.getByRole("button", { name: /スーパー北浜.*編集/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /スーパー北浜.*編集/ }));
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(mutationMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("変更を保存しました。")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /スーパー北浜.*のその他の操作/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /スーパー北浜.*削除/ }));
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() => expect(mutationMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("記録を削除しました。")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /コンビニ南.*のその他の操作/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /コンビニ南.*削除/ }));
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(mutationMock).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /コンビニ南.*のその他の操作/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /コンビニ南.*削除/ }));
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() => expect(mutationMock).toHaveBeenCalledTimes(3));
  });

  it("選択した明細のカテゴリ変更と一括削除を処理する", async () => {
    mockWeeklySummary(summaryResult);
    mutationMock
      .mockResolvedValueOnce({ updatedCount: 2 })
      .mockResolvedValueOnce({ deletedCount: 2 });

    renderSummaryPage();

    fireEvent.click(screen.getByRole("checkbox", { name: /スーパー北浜.*を選択/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /コンビニ南.*を選択/ }));
    expect(screen.getByText("明細2件を選択中")).toBeInTheDocument();

    const user = userEvent.setup();
    fireEvent.click(screen.getByRole("button", { name: "カテゴリを変更" }));
    await user.click(screen.getByLabelText("変更後のカテゴリ"));
    await user.click(screen.getByRole("option", { name: "日用品" }));
    await user.click(screen.getByRole("button", { name: "変更する" }));
    await waitFor(() => expect(mutationMock).toHaveBeenCalled());
    expect(await screen.findByText("明細2件のカテゴリを変更しました。")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("checkbox", { name: /スーパー北浜.*を選択/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /コンビニ南.*を選択/ }));
    fireEvent.click(screen.getByRole("button", { name: "削除" }));
    expect(screen.getByRole("heading", { name: "明細2件を削除しますか？" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    expect(await screen.findByText("明細2件を削除しました。")).toBeInTheDocument();
  });

  it("削除に失敗した場合はエラーを表示する", async () => {
    mutationMock.mockRejectedValueOnce(new Error("delete failed"));

    renderSummaryPage();

    fireEvent.click(screen.getByRole("button", { name: /コンビニ南.*のその他の操作/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /コンビニ南.*削除/ }));
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));

    await waitFor(() =>
      expect(
        screen.getByText("削除に失敗しました。時間をおいて再度お試しください。"),
      ).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const errorAlert = screen.getByRole("alert");
    const closeButton = errorAlert.querySelector("button");
    expect(closeButton).not.toBeNull();
    fireEvent.click(closeButton as HTMLButtonElement);
    expect(
      screen.queryByText("削除に失敗しました。時間をおいて再度お試しください。"),
    ).not.toBeInTheDocument();
  });

  it("1件の削除は、expenseEntryはexpenseEntryId・receiptはreceiptIdで呼ぶ", async () => {
    renderSummaryPage();

    fireEvent.click(screen.getByRole("button", { name: /スーパー北浜.*のその他の操作/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /スーパー北浜.*削除/ }));
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() => expect(mutationMock).toHaveBeenCalledTimes(1));
    expect(mutationMock).toHaveBeenLastCalledWith({ expenseEntryId: "expense-1" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /コンビニ南.*のその他の操作/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /コンビニ南.*削除/ }));
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() => expect(mutationMock).toHaveBeenCalledTimes(2));
    expect(mutationMock).toHaveBeenLastCalledWith({ receiptId: "receipt-1" });
    expect(await screen.findByText("記録を削除しました。")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("1件の削除の実行中は操作ボタンを無効にし、完了で戻す", async () => {
    let resolveDelete: () => void = () => {};
    mutationMock.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveDelete = resolve;
      }),
    );
    renderSummaryPage();

    fireEvent.click(screen.getByRole("button", { name: /コンビニ南.*のその他の操作/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /コンビニ南.*削除/ }));
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "削除する" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "キャンセル" })).toBeDisabled();

    resolveDelete();
    expect(await screen.findByText("記録を削除しました。")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("1件の削除に失敗してもdialogは開いたまま操作を戻し、再実行で成功できる", async () => {
    mutationMock.mockRejectedValueOnce(new Error("delete failed"));
    renderSummaryPage();

    fireEvent.click(screen.getByRole("button", { name: /コンビニ南.*のその他の操作/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /コンビニ南.*削除/ }));
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));

    expect(
      await screen.findByText("削除に失敗しました。時間をおいて再度お試しください。"),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "削除する" })).toBeEnabled();
    expect(screen.queryByText("記録を削除しました。")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "削除する" }));

    expect(await screen.findByText("記録を削除しました。")).toBeInTheDocument();
    expect(mutationMock).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(
      screen.queryByText("削除に失敗しました。時間をおいて再度お試しください。"),
    ).not.toBeInTheDocument();
  });
});
