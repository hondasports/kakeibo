import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { designTokens } from "../../../designTokens";
import { expectFocusVisibleOutline, findEmotionClassName } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { buildWeekBandDays } from "../lib/weekBand";
import { WeekWeatherBand } from "./WeekWeatherBand";

const { useReducedMotionMock } = vi.hoisted(() => ({ useReducedMotionMock: vi.fn() }));

vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framer-motion")>();
  return { ...actual, useReducedMotion: () => useReducedMotionMock() };
});

const days = buildWeekBandDays({
  weekStartDate: "2026-12-07",
  weekEndDate: "2026-12-13",
  today: "2026-12-12",
  expenses: [
    { date: "2026-12-07", amountYen: 1280 },
    { date: "2026-12-07", amountYen: 420 },
    { date: "2026-12-12", amountYen: 98_000 },
  ],
});

const emptyRecordDays = buildWeekBandDays({
  weekStartDate: "2026-12-07",
  weekEndDate: "2026-12-13",
  today: "2026-12-12",
  expenses: [],
});

const holidayDays = buildWeekBandDays({
  weekStartDate: "2025-12-29",
  weekEndDate: "2026-01-04",
  today: "2026-01-02",
  expenses: [{ date: "2026-01-01", amountYen: 300 }],
});

const holidayTodayDays = buildWeekBandDays({
  weekStartDate: "2025-12-29",
  weekEndDate: "2026-01-04",
  today: "2026-01-01",
  expenses: [{ date: "2026-01-01", amountYen: 300 }],
});

function getDayCell(dateLabel: string, bandName = "今週の記録") {
  const list = screen.getByRole("list", { name: bandName });
  const cell = within(list)
    .getAllByRole("listitem")
    .find((item) => item.textContent?.includes(dateLabel));
  if (!cell) throw new Error(`cell not found: ${dateLabel}`);
  return cell;
}

function getHolidayVisual(cell: HTMLElement) {
  const visual = cell.querySelector(".week-band-holiday-visual");
  if (!visual) throw new Error("holiday visual not found");
  return visual;
}

describe("WeekWeatherBand", () => {
  beforeEach(() => {
    useReducedMotionMock.mockReset();
    useReducedMotionMock.mockReturnValue(false);
  });

  it("7日を週の開始曜日から並べる", () => {
    renderWithProviders(<WeekWeatherBand days={days} showTotals />);

    const items = within(screen.getByRole("list", { name: "今週の記録" })).getAllByRole("listitem");
    expect(items).toHaveLength(7);
    expect(items[0]).toHaveTextContent("月");
    expect(items[6]).toHaveTextContent("日");
  });

  it("マーカーを消してもリストの意味が残るよう、ol に role=list を付ける", () => {
    renderWithProviders(<WeekWeatherBand days={days} showTotals />);

    expect(screen.getByRole("list", { name: "今週の記録" })).toHaveAttribute("role", "list");
  });

  it("今日のマスを色だけでなく「今日」の文字でも示す", () => {
    renderWithProviders(<WeekWeatherBand days={days} showTotals />);

    expect(getDayCell("12/12")).toHaveTextContent("今日");
    expect(getDayCell("12/12")).toHaveAttribute("aria-current", "date");
    expect(getDayCell("12/11")).not.toHaveTextContent("今日");
    expect(getDayCell("12/11")).not.toHaveAttribute("aria-current");
  });

  it("記録のない日は空として示し、読み上げでは「記録なし」とする", () => {
    renderWithProviders(<WeekWeatherBand days={days} showTotals />);

    const emptyCell = getDayCell("12/8");
    expect(emptyCell).toHaveTextContent("—");
    expect(emptyCell).toHaveTextContent("記録なし");
    expect(emptyCell).not.toHaveTextContent("件");
  });

  it("PC幅（showTotals）では各日のマスに件数と合計を出す", () => {
    renderWithProviders(<WeekWeatherBand days={days} showTotals />);

    expect(getDayCell("12/7")).toHaveTextContent("2件");
    expect(getDayCell("12/7")).toHaveTextContent("1,700円");
    expect(getDayCell("12/12")).toHaveTextContent("1件");
    expect(getDayCell("12/12")).toHaveTextContent("98,000円");
  });

  it("スマホ幅（showTotals なし）ではマスに件数だけを出し、合計は出さない", () => {
    renderWithProviders(<WeekWeatherBand days={days} showTotals={false} />);

    expect(getDayCell("12/7")).toHaveTextContent("2件");
    expect(getDayCell("12/7")).not.toHaveTextContent("1,700円");
  });

  it("目印の日（保存した日）は「保存」の文字を付け、ほかの日には付けない", () => {
    renderWithProviders(<WeekWeatherBand days={days} markedDate="2026-12-12" showTotals />);

    expect(getDayCell("12/12")).toHaveTextContent("保存");
    expect(getDayCell("12/7")).not.toHaveTextContent("保存");
  });

  it("入力対象の日は「入力」の文字で示し、ほかの日には付けない", () => {
    renderWithProviders(<WeekWeatherBand days={days} inputDate="2026-12-08" showTotals />);

    expect(getDayCell("12/8")).toHaveTextContent("入力");
    expect(getDayCell("12/7")).not.toHaveTextContent("入力");
  });

  it("読み込み中は枠と曜日・日付を出し、件数と金額の場所だけ静かに待つ", () => {
    renderWithProviders(<WeekWeatherBand days={days} isLoading onDaySelect={vi.fn()} showTotals />);

    const band = screen.getByRole("list", { name: "今週の記録を読み込み中" });
    expect(band).toHaveAttribute("aria-busy", "true");
    expect(within(band).getAllByRole("listitem")).toHaveLength(7);
    expect(getDayCell("12/7", "今週の記録を読み込み中")).toHaveTextContent("月");
    expect(getDayCell("12/7", "今週の記録を読み込み中")).toHaveTextContent("12/7");
    expect(band).not.toHaveTextContent("—");
    expect(band).not.toHaveTextContent("2件");
    expect(band).not.toHaveTextContent("1,700円");
    expect(band.querySelectorAll(".quiet-loading-line")).toHaveLength(14);
    expect(band.querySelector(".MuiSkeleton-root")).toBeNull();
    expect(within(band).queryByRole("button")).not.toBeInTheDocument();
  });

  it("週のラベルを変えたときも、読み込み中はその週の読み込み中ラベルにする", () => {
    renderWithProviders(
      <WeekWeatherBand ariaLabel="表示中の週の記録" days={days} isLoading showTotals />,
    );

    const band = screen.getByRole("list", { name: "表示中の週の記録を読み込み中" });
    expect(band).toHaveAttribute("aria-busy", "true");
  });

  it("読み込み中と0件表示で、件数・金額エリアの行数を揃える", () => {
    const loadingView = renderWithProviders(
      <WeekWeatherBand days={emptyRecordDays} isLoading showTotals />,
    );
    const loadingCell = getDayCell("12/8", "今週の記録を読み込み中");
    expect(loadingCell.querySelectorAll(".quiet-loading-line")).toHaveLength(2);
    loadingView.unmount();

    renderWithProviders(<WeekWeatherBand days={emptyRecordDays} showTotals />);
    expect(getDayCell("12/8").querySelectorAll(".week-band-record-line")).toHaveLength(2);
  });

  it("週の日付が分かるまでは日付を出さず、従来と同じ高さの空白で待つ", () => {
    renderWithProviders(<WeekWeatherBand days={[]} isLoading showTotals />);

    const band = screen.getByRole("list", { name: "今週の記録を読み込み中" });
    expect(within(band).queryByRole("listitem")).not.toBeInTheDocument();
    expect(band).toBeEmptyDOMElement();
    expect(findEmotionClassName(band, "height:\\s*120px")).toBeTruthy();
  });

  it("支出の重さを週内相対の段階でマスに対応付ける", () => {
    renderWithProviders(<WeekWeatherBand days={days} showTotals />);

    expect(getDayCell("12/8")).toHaveAttribute("data-expense-weight", "0");
    expect(getDayCell("12/7")).toHaveAttribute("data-expense-weight", "1");
    expect(getDayCell("12/12")).toHaveAttribute("data-expense-weight", "3");
  });

  it("今日以外は支出の重さを3段階の背景の濃淡で示す", () => {
    const shadedDays = buildWeekBandDays({
      weekStartDate: "2026-12-07",
      weekEndDate: "2026-12-13",
      today: "2026-12-13",
      expenses: [
        { date: "2026-12-07", amountYen: 100 },
        { date: "2026-12-08", amountYen: 200 },
        { date: "2026-12-09", amountYen: 300 },
      ],
    });
    renderWithProviders(<WeekWeatherBand days={shadedDays} showTotals />);

    expect(getDayCell("12/7")).toHaveAttribute("data-expense-weight", "1");
    expect(getComputedStyle(getDayCell("12/7")).backgroundColor).toBe("rgba(139, 94, 60, 0.06)");
    expect(getDayCell("12/8")).toHaveAttribute("data-expense-weight", "2");
    expect(getComputedStyle(getDayCell("12/8")).backgroundColor).toBe("rgba(139, 94, 60, 0.12)");
    expect(getDayCell("12/9")).toHaveAttribute("data-expense-weight", "3");
    expect(getComputedStyle(getDayCell("12/9")).backgroundColor).toBe("rgba(139, 94, 60, 0.18)");
  });

  it("今日は支出の重さを内側線の太さで示す", () => {
    const cases = [
      { amountYen: 100, level: "1", width: "1px" },
      { amountYen: 200, level: "2", width: "2px" },
      { amountYen: 300, level: "3", width: "3px" },
    ];

    for (const { amountYen, level, width } of cases) {
      const todayWeightedDays = buildWeekBandDays({
        weekStartDate: "2026-12-07",
        weekEndDate: "2026-12-13",
        today: "2026-12-12",
        expenses: [
          { date: "2026-12-07", amountYen: 300 },
          { date: "2026-12-12", amountYen },
        ],
      });
      const view = renderWithProviders(<WeekWeatherBand days={todayWeightedDays} showTotals />);

      const todayCell = getDayCell("12/12");
      const todayStyle = getComputedStyle(todayCell);
      expect(todayCell).toHaveAttribute("data-expense-weight", level);
      expect(todayStyle.backgroundColor).toBe("rgb(139, 94, 60)");
      expect(todayStyle.boxShadow).toContain("inset");
      expect(todayStyle.boxShadow).toMatch(new RegExp(`(?:^|\\s)${width}(?:\\s|$)`));
      expect(todayStyle.boxShadow).toContain("rgb(255, 255, 255)");
      view.unmount();
    }

    renderWithProviders(<WeekWeatherBand days={emptyRecordDays} showTotals />);
    expect(getComputedStyle(getDayCell("12/12")).boxShadow).toBe("none");
  });

  it("PC幅では祝日名を出し、日付をコーラル系の暗い色にする", async () => {
    renderWithProviders(<WeekWeatherBand days={holidayDays} showTotals />);

    const cell = getDayCell("1/1");
    await within(cell).findAllByText("元日");
    expect(getHolidayVisual(cell)).toHaveTextContent("元日");

    const dateText = cell.querySelector(".week-band-holiday-date");
    expect(dateText).not.toBeNull();
    expect(getComputedStyle(dateText as Element).color).toBe("rgb(152, 68, 27)");
  });

  it("スマホ幅では祝の1字を出し、読み上げ用に祝日名の全文を残す", async () => {
    renderWithProviders(<WeekWeatherBand days={holidayDays} showTotals={false} />);

    const cell = getDayCell("1/1");
    await within(cell).findAllByText("元日");
    expect(getHolidayVisual(cell)).toHaveTextContent("祝");
    const fullNameTexts = within(cell).getAllByText("元日");
    expect(fullNameTexts).toHaveLength(1);
    expect(fullNameTexts[0].closest('[aria-hidden="true"]')).toBeNull();
  });

  it("buttonの読み上げには画面幅によらず祝日名の全文を入れる", async () => {
    renderWithProviders(
      <WeekWeatherBand days={holidayDays} onDaySelect={vi.fn()} showTotals={false} />,
    );

    expect(
      await screen.findByRole("button", {
        name: "1月1日（木・元日）の支出1件、合計300円へ移動",
      }),
    ).toBeInTheDocument();
  });

  it("今日が祝日のときは今日の強調を優先し、祝日名も今日の文字色で出す", async () => {
    renderWithProviders(<WeekWeatherBand days={holidayTodayDays} showTotals />);

    const cell = getDayCell("1/1");
    await within(cell).findAllByText("元日");
    expect(getComputedStyle(cell).backgroundColor).toBe("rgb(139, 94, 60)");
    expect(getComputedStyle(getHolidayVisual(cell)).color).toBe("rgb(255, 255, 255)");
  });

  it("入力用の操作では支出のない今日以前を選べ、未来日は押せない", async () => {
    const user = userEvent.setup();
    const onDaySelect = vi.fn();
    const inputDays = buildWeekBandDays({
      weekStartDate: "2026-12-07",
      weekEndDate: "2026-12-13",
      today: "2026-12-12",
      expenses: [{ date: "2026-12-13", amountYen: 100 }],
    });

    renderWithProviders(
      <WeekWeatherBand days={inputDays} dayAction="input" onDaySelect={onDaySelect} showTotals />,
    );

    const emptyDayButton = screen.getByRole("button", { name: "12月8日（火）に記録する" });
    const todayButton = screen.getByRole("button", { name: "12月12日（土・今日）に記録する" });
    const futureButton = screen.getByRole("button", { name: "12月13日（日）に記録する" });
    expect(emptyDayButton).toBeEnabled();
    expect(todayButton).toBeEnabled();
    expect(futureButton).toBeDisabled();

    await user.click(emptyDayButton);
    expect(onDaySelect).toHaveBeenCalledWith(
      expect.objectContaining({ isoDate: "2026-12-08", expenseCount: 0 }),
    );
  });

  it("入力用の日ボタンに内側のフォーカス輪郭を付ける", () => {
    const inputDays = buildWeekBandDays({
      weekStartDate: "2026-12-07",
      weekEndDate: "2026-12-13",
      today: "2026-12-12",
      expenses: [],
    });

    renderWithProviders(
      <WeekWeatherBand days={inputDays} dayAction="input" onDaySelect={vi.fn()} showTotals />,
    );

    expectFocusVisibleOutline(screen.getByRole("button", { name: "12月8日（火）に記録する" }), {
      outlineOffset: "-2px",
      outlineColor: designTokens.color.primary.main,
    });
    expectFocusVisibleOutline(
      screen.getByRole("button", { name: "12月12日（土・今日）に記録する" }),
      {
        outlineOffset: "-2px",
        outlineColor: designTokens.color.primary.contrastText,
      },
    );
  });

  it("支出のある日をキーボードで選べ、支出のない日は押せない", async () => {
    const user = userEvent.setup();
    const onDaySelect = vi.fn();
    renderWithProviders(<WeekWeatherBand days={days} onDaySelect={onDaySelect} showTotals />);

    const expenseDayButton = screen.getByRole("button", {
      name: "12月7日（月）の支出2件、合計1,700円へ移動",
    });
    const emptyDayButton = screen.getByRole("button", { name: "12月8日（火）は支出がありません" });
    const todayButton = screen.getByRole("button", {
      name: "12月12日（土・今日）の支出1件、合計98,000円へ移動",
    });
    expect(emptyDayButton).toBeDisabled();
    expect(todayButton).toHaveAttribute("aria-current", "date");

    await user.click(emptyDayButton);
    expect(onDaySelect).not.toHaveBeenCalled();

    expenseDayButton.focus();
    await user.keyboard("{Enter}");
    expect(onDaySelect).toHaveBeenCalledWith(
      expect.objectContaining({ isoDate: "2026-12-07", expenseCount: 2 }),
    );
  });

  it("動きを減らす設定では、マスの中身を動きなしで描く", () => {
    useReducedMotionMock.mockReturnValue(true);
    renderWithProviders(<WeekWeatherBand days={days} markedDate="2026-12-12" showTotals />);

    expect(getDayCell("12/12").querySelector("[data-band-motion]")).toHaveAttribute(
      "data-band-motion",
      "none",
    );
  });

  it("動きを減らす設定でなければ、マスの中身を状態変化の動きで描く", () => {
    renderWithProviders(<WeekWeatherBand days={days} markedDate="2026-12-12" showTotals />);

    expect(getDayCell("12/12").querySelector("[data-band-motion]")).toHaveAttribute(
      "data-band-motion",
      "fill",
    );
  });
});
