import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatYen } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import {
  collectDocumentCssText,
  expectFocusVisibleOutline,
  findEmotionClassName,
  mediaMinWidthRule,
} from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { MonthlySpendingCalendar } from "./MonthlySpendingCalendar";

function expectTotalTextHiddenOnXs(element: Element) {
  const className = findEmotionClassName(element, "display\\s*:");
  expect(className).toBeTruthy();

  const css = collectDocumentCssText();
  expect(css).toMatch(mediaMinWidthRule(className!, "0px", "display:\\s*none"));
  expect(css).toMatch(mediaMinWidthRule(className!, "900px", "display:\\s*block"));
}

function getWeekRows() {
  return screen.getAllByRole("list", { name: /の週$/ });
}

function expectTodayFocusVisibleOutline(element: Element) {
  const className = Array.from(element.classList).find((name) => name.startsWith("css-"));
  expect(className).toBeTruthy();

  const css = collectDocumentCssText();
  expect(css).toMatch(
    new RegExp(
      `\\.${className}:focus-visible\\s*\\{[^}]*outline-color:\\s*${designTokens.color.primary.contrastText}(?:;|\\s|})`,
      "i",
    ),
  );
}

describe("MonthlySpendingCalendar", () => {
  it("週開始曜日にそろえた週の行を縦に積み、曜日・日付・件数と合計を表示する", () => {
    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[
          { amountYen: 1200, date: "2026-07-01" },
          { amountYen: 800, date: "2026-07-01" },
          { amountYen: 5000, date: "2026-07-15" },
        ]}
        month="2026-07"
        onDateSelect={vi.fn()}
        weeklyStartDay={3}
      />,
    );

    expect(screen.getByRole("heading", { name: "週ごとの支出" })).toBeInTheDocument();
    const rows = getWeekRows();
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveAccessibleName("2026年7月1日から2026年7月7日の週");

    for (const row of rows) {
      expect(within(row).getAllByRole("listitem")).toHaveLength(7);
    }
    const firstRowItems = within(rows[0]).getAllByRole("listitem");
    expect(firstRowItems[0]).toHaveTextContent("水");
    expect(firstRowItems[0]).toHaveTextContent("7/1");

    const day = screen.getByRole("button", {
      name: "2026年7月1日、支出2件、合計2,000円",
    });
    expect(day).toHaveTextContent("2件");
    expect(day).toHaveTextContent(formatYen(2000));
  });

  it("月外の日は「月外」の文字で示し、件数・合計を出さず押せないようにする", () => {
    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[
          { amountYen: 500, date: "2026-06-30" },
          { amountYen: 1000, date: "2026-07-01" },
          { amountYen: 700, date: "2026-08-01" },
        ]}
        month="2026-07"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    for (const name of ["2026年6月30日（月外）", "2026年8月1日（月外）"]) {
      const outsideDay = screen.getByRole("button", { name });
      expect(outsideDay).toBeDisabled();
      expect(outsideDay).toHaveAttribute("data-in-month", "false");
      expect(outsideDay).toHaveTextContent("月外");
      expect(outsideDay).not.toHaveTextContent("件");
      expect(outsideDay).not.toHaveTextContent("円");
    }

    expect(
      screen.getByRole("button", { name: "2026年7月1日、支出1件、合計1,000円" }),
    ).toBeEnabled();
  });

  it("記録のない日は空として示し、読み上げでは「記録なし」とする", () => {
    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[]}
        month="2026-07"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    const emptyDay = screen.getByRole("button", { name: "2026年7月2日、記録なし" });
    expect(emptyDay).toHaveTextContent("—");
    expect(emptyDay).toHaveTextContent("記録なし");
    expect(emptyDay).not.toHaveTextContent("0件");
  });

  it("日付をキーボードで選ぶと選択コールバックへISO日付を渡す", async () => {
    const user = userEvent.setup();
    const onDateSelect = vi.fn();

    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[]}
        month="2026-07"
        onDateSelect={onDateSelect}
        weeklyStartDay={1}
      />,
    );

    const day = screen.getByRole("button", { name: "2026年7月10日、記録なし" });
    day.focus();
    await user.keyboard("{Enter}");

    expect(onDateSelect).toHaveBeenCalledWith("2026-07-10");
  });

  it("選択中の日を aria-pressed と色だけに頼らない内側の線で示す", () => {
    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[]}
        month="2026-07"
        onDateSelect={vi.fn()}
        selectedDate="2026-07-10"
        weeklyStartDay={1}
      />,
    );

    const selectedDay = screen.getByRole("button", { name: "2026年7月10日、記録なし" });
    expect(selectedDay).toHaveAttribute("aria-pressed", "true");
    expect(selectedDay).toHaveStyle({
      boxShadow: `inset 0 0 0 2px ${designTokens.color.secondary.main}`,
    });
  });

  it("波紋を止めた日付操作に内側のフォーカス輪郭を付ける", () => {
    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[]}
        month="2026-07"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    expectFocusVisibleOutline(screen.getByRole("button", { name: "2026年7月10日、記録なし" }), {
      outlineOffset: "-2px",
    });
  });

  it("合計はSPでは隠し、md以上では表示する", () => {
    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[{ amountYen: 5000, date: "2026-07-15" }]}
        month="2026-07"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    const amountDay = screen.getByRole("button", {
      name: "2026年7月15日、支出1件、合計5,000円",
    });
    expectTotalTextHiddenOnXs(within(amountDay).getByText(formatYen(5000)));
  });

  it("読み込み中は週の枠と日付を出し、件数と金額を待つ", () => {
    const { container } = renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[]}
        isLoading
        month="2026-07"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    expect(screen.getByTestId("monthly-spending-calendar-loading")).toBeInTheDocument();
    const rows = screen.getAllByRole("list", { name: /の週を読み込み中$/ });
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveTextContent("7/1");
    expect(container).not.toHaveTextContent("—");
    const loadingDay = screen.getByRole("button", { name: "2026年7月1日、読み込み中" });
    expect(loadingDay).toBeDisabled();
  });

  it("週開始曜日が分かるまでは日付を推測せず空白で待つ", () => {
    const { container } = renderWithProviders(
      <MonthlySpendingCalendar expenses={[]} isLoading month="2026-07" onDateSelect={vi.fn()} />,
    );

    expect(screen.getByTestId("monthly-spending-calendar-loading")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "週ごとの支出を読み込み中" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: /の週/ })).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent("7/1");
    expect(container.querySelectorAll("[data-monthly-loading-blank-row]")).toHaveLength(5);
  });
});

describe("MonthlySpendingCalendar の今日より後の日", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function setToday(instant: string) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(instant));
  }

  it("今日は「今日」の文字と aria-current で示す", () => {
    setToday("2026-11-18T03:00:00+09:00");

    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[]}
        month="2026-11"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    const today = screen.getByRole("button", { name: "2026年11月18日、記録なし" });
    expect(today).toHaveTextContent("今日");
    expect(today).toHaveAttribute("aria-current", "date");
  });

  it("今日と隣の日で、件数の前にある状態表示領域を同じ構造と高さ指定にそろえる", () => {
    setToday("2026-11-18T03:00:00+09:00");

    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[
          { amountYen: 500, date: "2026-11-17" },
          { amountYen: 800, date: "2026-11-18" },
        ]}
        month="2026-11"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    const getStatusClassName = (day: HTMLElement) => {
      const status = day.querySelector(".monthly-week-band-day-status");
      const record = day.querySelector(".monthly-week-band-day-record");
      expect(status).not.toBeNull();
      expect(record).not.toBeNull();
      expect(status?.nextElementSibling).toBe(record);
      expect(record).toHaveTextContent("1件");

      const className = Array.from(status?.classList ?? []).find((name) => name.startsWith("css-"));
      expect(className).toBeTruthy();
      expect(collectDocumentCssText()).toMatch(
        new RegExp(`\\.${className}\\s*\\{[^}]*min-height:`, "i"),
      );
      return className;
    };

    const yesterday = screen.getByRole("button", {
      name: "2026年11月17日、支出1件、合計500円",
    });
    const today = screen.getByRole("button", {
      name: "2026年11月18日、支出1件、合計800円",
    });
    expect(getStatusClassName(today)).toBe(getStatusClassName(yesterday));
  });

  it("今日の主色の地の上では白いフォーカス輪郭を付ける", () => {
    setToday("2026-11-18T03:00:00+09:00");

    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[]}
        month="2026-11"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    const today = screen.getByRole("button", { name: "2026年11月18日、記録なし" });
    expectTodayFocusVisibleOutline(today);

    today.classList.add("Mui-focusVisible");
    expect(getComputedStyle(today).outlineColor).toBe("rgb(255, 255, 255)");
    expect(getComputedStyle(today).outlineOffset).toBe("-2px");
  });

  it("今日より後の記録が無い日は「これから」と示し、押せないようにする", () => {
    setToday("2026-11-18T03:00:00+09:00");

    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[]}
        month="2026-11"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    const yesterday = screen.getByRole("button", { name: "2026年11月17日、記録なし" });
    const today = screen.getByRole("button", { name: "2026年11月18日、記録なし" });
    const tomorrow = screen.getByRole("button", { name: "2026年11月19日（これからの日）" });

    expect(yesterday).toBeEnabled();
    expect(today).toBeEnabled();
    expect(tomorrow).toBeDisabled();
    expect(tomorrow).toHaveTextContent("これから");
  });

  it("今日より後の日でも、支出の記録がある日は件数を出して押せるようにする", () => {
    setToday("2026-11-18T03:00:00+09:00");

    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[{ amountYen: 5000, date: "2026-11-20" }]}
        month="2026-11"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    const expenseDay = screen.getByRole("button", {
      name: "2026年11月20日、支出1件、合計5,000円",
    });
    expect(expenseDay).toBeEnabled();
    expect(expenseDay).toHaveTextContent("1件");
    expect(expenseDay).toHaveTextContent(formatYen(5000));
  });

  it("今日より後の日でも、収入だけの記録がある日は押せるようにする", () => {
    setToday("2026-11-18T03:00:00+09:00");

    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[]}
        incomes={[{ amountYen: 250000, date: "2026-11-21" }]}
        month="2026-11"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    const incomeDay = screen.getByRole("button", { name: "2026年11月21日、収入の記録あり" });
    expect(incomeDay).toBeEnabled();
    expect(incomeDay).toHaveTextContent("—");
  });

  it("月をまたぐ判定でも、来月以降の記録が無い日は押せない", () => {
    setToday("2026-11-18T03:00:00+09:00");

    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[]}
        month="2026-12"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    const firstDay = screen.getByRole("button", { name: "2026年12月1日（これからの日）" });
    expect(firstDay).toBeDisabled();
  });

  it("過去の月の日は、支出が0円でも空の日として押せる", () => {
    setToday("2026-11-18T03:00:00+09:00");

    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[]}
        month="2026-10"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    const lastDay = screen.getByRole("button", { name: "2026年10月31日、記録なし" });
    expect(lastDay).toBeEnabled();
  });

  it("日本時間の日付で今日を判定する（UTCでは前日の15:00以降）", () => {
    setToday("2026-11-18T15:00:00Z");

    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[]}
        month="2026-11"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );

    expect(screen.getByRole("button", { name: "2026年11月19日、記録なし" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "2026年11月20日（これからの日）" })).toBeDisabled();
  });
});
