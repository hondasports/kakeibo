import { describe, expect, it } from "vitest";
import {
  buildMonthlySpendingCalendarData,
  isDateInMonth,
  isFutureCalendarDate,
} from "./monthlySpendingCalendar";

describe("monthlySpendingCalendar", () => {
  it("ユーザー設定の週開始曜日で、月に重なる週の行を作る", () => {
    const result = buildMonthlySpendingCalendarData({
      month: "2026-07",
      expenses: [],
      today: "2026-07-15",
      weeklyStartDay: 3,
    });

    expect(result.weeks).toHaveLength(5);
    expect(result.weeks[0].weekStartDate).toBe("2026-07-01");
    expect(result.weeks[0].weekEndDate).toBe("2026-07-07");
    expect(result.weeks[0].days.map((day) => day.isoDate)).toEqual([
      "2026-07-01",
      "2026-07-02",
      "2026-07-03",
      "2026-07-04",
      "2026-07-05",
      "2026-07-06",
      "2026-07-07",
    ]);
    expect(result.weeks[0].days.map((day) => day.weekdayLabel)).toEqual([
      "水",
      "木",
      "金",
      "土",
      "日",
      "月",
      "火",
    ]);
    expect(result.weeks[4].weekStartDate).toBe("2026-07-29");
    expect(result.weeks[4].weekEndDate).toBe("2026-08-04");
  });

  it("月に重なる週だけを作り、6週に広がる月とちょうど4週の月を扱う", () => {
    const august = buildMonthlySpendingCalendarData({
      month: "2026-08",
      expenses: [],
      today: "2026-08-15",
      weeklyStartDay: 0,
    });
    expect(august.weeks).toHaveLength(6);
    expect(august.weeks[0].weekStartDate).toBe("2026-07-26");
    expect(august.weeks[5].weekEndDate).toBe("2026-09-05");

    const february = buildMonthlySpendingCalendarData({
      month: "2026-02",
      expenses: [],
      today: "2026-02-15",
      weeklyStartDay: 0,
    });
    expect(february.weeks).toHaveLength(4);
    expect(february.weeks[0].weekStartDate).toBe("2026-02-01");
    expect(february.weeks[3].weekEndDate).toBe("2026-02-28");
  });

  it("年が4桁未満でも4桁の年と同じように週を作る", () => {
    for (const month of ["0100-06", "2026-06"]) {
      const result = buildMonthlySpendingCalendarData({
        month,
        expenses: [],
        today: `${month}-15`,
        weeklyStartDay: 1,
      });

      expect(result.weeks.length).toBeGreaterThan(0);
      expect(result.weeks[0].days).toHaveLength(7);
      expect(result.weeks[0].weekStartDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("日ごとの支出件数と合計を集計し、月外の日では0件0円にする", () => {
    const result = buildMonthlySpendingCalendarData({
      month: "2026-07",
      expenses: [
        { amountYen: 500, date: "2026-06-30" },
        { amountYen: 1200, date: "2026-07-01" },
        { amountYen: 800, date: "2026-07-01" },
        { amountYen: 5000, date: "2026-07-15" },
        { amountYen: 700, date: "2026-08-01" },
      ],
      today: "2026-07-15",
      weeklyStartDay: 1,
    });

    const firstWeek = result.weeks[0];
    expect(firstWeek.days[0]).toMatchObject({
      isoDate: "2026-06-29",
      isInMonth: false,
      expenseCount: 0,
      expenseTotalYen: 0,
    });
    expect(firstWeek.days[1]).toMatchObject({
      isoDate: "2026-06-30",
      isInMonth: false,
      expenseCount: 0,
      expenseTotalYen: 0,
    });
    expect(firstWeek.days[2]).toMatchObject({
      isoDate: "2026-07-01",
      isInMonth: true,
      expenseCount: 2,
      expenseTotalYen: 2000,
    });

    const allDays = result.weeks.flatMap((week) => week.days);
    expect(allDays.find((day) => day.isoDate === "2026-07-15")).toMatchObject({
      isInMonth: true,
      expenseCount: 1,
      expenseTotalYen: 5000,
    });
    expect(allDays.find((day) => day.isoDate === "2026-08-01")).toMatchObject({
      isInMonth: false,
      expenseCount: 0,
      expenseTotalYen: 0,
    });
  });

  it("収入は支出件数・合計へ入れず、記録の有無だけに使う", () => {
    const result = buildMonthlySpendingCalendarData({
      month: "2026-07",
      expenses: [],
      incomes: [
        { amountYen: 10000, date: "2026-06-30" },
        { amountYen: 250000, date: "2026-07-01" },
      ],
      today: "2026-07-15",
      weeklyStartDay: 1,
    });

    const allDays = result.weeks.flatMap((week) => week.days);
    expect(allDays.find((day) => day.isoDate === "2026-07-01")).toMatchObject({
      expenseCount: 0,
      expenseTotalYen: 0,
      hasIncome: true,
      isInMonth: true,
    });
    expect(allDays.find((day) => day.isoDate === "2026-06-30")).toMatchObject({
      hasIncome: false,
      isInMonth: false,
    });
  });

  it("日付が対象月に属するかを厳密に判定する", () => {
    expect(isDateInMonth("2026-07-31", "2026-07")).toBe(true);
    expect(isDateInMonth("2026-07-32", "2026-07")).toBe(false);
    expect(isDateInMonth("2026-08-01", "2026-07")).toBe(false);
    expect(isDateInMonth("2026-7-01", "2026-07")).toBe(false);
    expect(isDateInMonth("invalid", "2026-07")).toBe(false);
    expect(isDateInMonth("0099-12-15", "0099-12")).toBe(false);
    expect(isDateInMonth("0100-02-28", "0100-02")).toBe(true);
  });

  it("日付が今日より後かどうかを、今日当日を含めずに判定する", () => {
    expect(isFutureCalendarDate("2026-11-17", "2026-11-18")).toBe(false);
    expect(isFutureCalendarDate("2026-11-18", "2026-11-18")).toBe(false);
    expect(isFutureCalendarDate("2026-11-19", "2026-11-18")).toBe(true);
    expect(isFutureCalendarDate("2026-12-01", "2026-11-30")).toBe(true);
    expect(isFutureCalendarDate("2026-11-30", "2026-12-01")).toBe(false);
    expect(isFutureCalendarDate("2027-01-01", "2026-12-31")).toBe(true);
  });

  it("不正な金額は従来どおり0円として扱い、件数には数える", () => {
    const result = buildMonthlySpendingCalendarData({
      month: "2026-07",
      expenses: [
        { amountYen: Number.NaN, date: "2026-07-01" },
        { amountYen: -100, date: "2026-07-01" },
        { amountYen: 1000, date: "2026-07-01" },
      ],
      today: "2026-07-15",
      weeklyStartDay: 1,
    });

    const day = result.weeks
      .flatMap((week) => week.days)
      .find((item) => item.isoDate === "2026-07-01");
    expect(day).toMatchObject({ expenseCount: 3, expenseTotalYen: 1000 });
  });

  it("不正な月は空の週一覧として扱う", () => {
    expect(
      buildMonthlySpendingCalendarData({
        month: "2026-13",
        expenses: [],
        today: "2026-07-15",
        weeklyStartDay: 1,
      }),
    ).toEqual({ weeks: [] });
  });
});
