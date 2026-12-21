import { describe, expect, it, vi } from "vitest";
import { buildWeekBandDays } from "./weekBand";

describe("buildWeekBandDays", () => {
  it("週の開始日から終了日までの7日を、開始日の曜日から並べる", () => {
    const sundayStart = buildWeekBandDays({
      weekStartDate: "2026-12-13",
      weekEndDate: "2026-12-19",
      today: "2026-12-13",
      expenses: [],
    });
    expect(sundayStart.map((day) => day.weekdayLabel)).toEqual([
      "日",
      "月",
      "火",
      "水",
      "木",
      "金",
      "土",
    ]);

    const mondayStart = buildWeekBandDays({
      weekStartDate: "2026-12-07",
      weekEndDate: "2026-12-13",
      today: "2026-12-13",
      expenses: [],
    });
    expect(mondayStart.map((day) => day.weekdayLabel)).toEqual([
      "月",
      "火",
      "水",
      "木",
      "金",
      "土",
      "日",
    ]);
    expect(mondayStart.map((day) => day.isoDate)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
  });

  it("今日だけを isToday にし、今日より後の日を isFuture にする", () => {
    const days = buildWeekBandDays({
      weekStartDate: "2026-12-07",
      weekEndDate: "2026-12-13",
      today: "2026-12-09",
      expenses: [],
    });
    expect(days.filter((day) => day.isToday).map((day) => day.isoDate)).toEqual(["2026-12-09"]);
    expect(days.filter((day) => day.isFuture).map((day) => day.isoDate)).toEqual([
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
  });

  it.each([
    {
      label: "月またぎ",
      weekStartDate: "2026-11-29",
      weekEndDate: "2026-12-05",
      today: "2026-11-30",
      future: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"],
    },
    {
      label: "年またぎ",
      weekStartDate: "2026-12-27",
      weekEndDate: "2027-01-02",
      today: "2026-12-31",
      future: ["2027-01-01", "2027-01-02"],
    },
  ])("$label の週でも、今日の翌日からを isFuture にする", ({ future, ...input }) => {
    const days = buildWeekBandDays({ ...input, expenses: [] });
    expect(days.filter((day) => day.isFuture).map((day) => day.isoDate)).toEqual(future);
  });

  it("支出を日付ごとに件数と合計へ集計し、記録のない日は0件0円にする", () => {
    const days = buildWeekBandDays({
      weekStartDate: "2026-12-07",
      weekEndDate: "2026-12-13",
      today: "2026-12-13",
      expenses: [
        { date: "2026-12-07", amountYen: 1280 },
        { date: "2026-12-07", amountYen: 420 },
        { date: "2026-12-13", amountYen: 98_000 },
      ],
    });
    const byDate = Object.fromEntries(
      days.map((day) => [day.isoDate, [day.expenseCount, day.expenseTotalYen]]),
    );
    expect(byDate).toEqual({
      "2026-12-07": [2, 1700],
      "2026-12-08": [0, 0],
      "2026-12-09": [0, 0],
      "2026-12-10": [0, 0],
      "2026-12-11": [0, 0],
      "2026-12-12": [0, 0],
      "2026-12-13": [1, 98_000],
    });
  });

  it("週の範囲外の日付の支出は数えない", () => {
    const days = buildWeekBandDays({
      weekStartDate: "2026-12-07",
      weekEndDate: "2026-12-13",
      today: "2026-12-13",
      expenses: [
        { date: "2026-12-06", amountYen: 500 },
        { date: "2026-12-14", amountYen: 700 },
      ],
    });
    expect(days.every((day) => day.expenseCount === 0 && day.expenseTotalYen === 0)).toBe(true);
  });

  it("週内の最大支出額に対する割合で、支出の重さを3段階に分ける", () => {
    const days = buildWeekBandDays({
      weekStartDate: "2026-12-07",
      weekEndDate: "2026-12-13",
      today: "2026-12-13",
      expenses: [
        { date: "2026-12-07", amountYen: 100 },
        { date: "2026-12-08", amountYen: 200 },
        { date: "2026-12-09", amountYen: 300 },
      ],
    });

    expect(Object.fromEntries(days.map((day) => [day.isoDate, day.expenseWeightLevel]))).toEqual({
      "2026-12-07": 1,
      "2026-12-08": 2,
      "2026-12-09": 3,
      "2026-12-10": 0,
      "2026-12-11": 0,
      "2026-12-12": 0,
      "2026-12-13": 0,
    });
  });

  it("支出の重さの最大額は週の範囲内だけで決める", () => {
    const days = buildWeekBandDays({
      weekStartDate: "2026-12-07",
      weekEndDate: "2026-12-13",
      today: "2026-12-13",
      expenses: [
        { date: "2026-12-06", amountYen: 99_999 },
        { date: "2026-12-07", amountYen: 100 },
        { date: "2026-12-08", amountYen: 200 },
      ],
    });

    expect(days.find((day) => day.isoDate === "2026-12-07")?.expenseWeightLevel).toBe(2);
    expect(days.find((day) => day.isoDate === "2026-12-08")?.expenseWeightLevel).toBe(3);
  });

  it("日付ラベルは M/D にする", () => {
    const days = buildWeekBandDays({
      weekStartDate: "2026-12-28",
      weekEndDate: "2027-01-03",
      today: "2026-12-28",
      expenses: [],
    });
    expect(days.map((day) => day.dateLabel)).toEqual([
      "12/28",
      "12/29",
      "12/30",
      "12/31",
      "1/1",
      "1/2",
      "1/3",
    ]);
  });

  it("夏時間の切り替え週（America/Santiago 2026-09-06〜2026-09-12）でも7日間と最終日の支出を欠落させない", () => {
    vi.stubEnv("TZ", "America/Santiago");
    try {
      const days = buildWeekBandDays({
        weekStartDate: "2026-09-06",
        weekEndDate: "2026-09-12",
        today: "2026-09-12",
        expenses: [{ date: "2026-09-12", amountYen: 1500 }],
      });

      expect(days.map((day) => day.isoDate)).toEqual([
        "2026-09-06",
        "2026-09-07",
        "2026-09-08",
        "2026-09-09",
        "2026-09-10",
        "2026-09-11",
        "2026-09-12",
      ]);
      expect(days.map((day) => day.weekdayLabel)).toEqual([
        "日",
        "月",
        "火",
        "水",
        "木",
        "金",
        "土",
      ]);
      expect(days[6]).toMatchObject({
        isoDate: "2026-09-12",
        dateLabel: "9/12",
        isToday: true,
        expenseCount: 1,
        expenseTotalYen: 1500,
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
