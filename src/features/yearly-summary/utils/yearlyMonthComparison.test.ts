import { describe, expect, it } from "vitest";
import { buildYearlyMonthComparisonRows } from "./yearlyMonthComparison";

describe("buildYearlyMonthComparisonRows", () => {
  it("12か月の支出を最大月100%の同じ縮尺にする", () => {
    const rows = buildYearlyMonthComparisonRows([
      { month: "2026-01", totalAmountYen: 1500, totalIncomeYen: 10000 },
      { month: "2026-02", totalAmountYen: 3000, totalIncomeYen: 20000 },
      { month: "2026-03", totalAmountYen: 0, totalIncomeYen: 30000 },
    ]);

    expect(rows).toEqual([
      {
        month: "2026-01",
        totalAmountYen: 1500,
        totalIncomeYen: 10000,
        expenseWidthPercent: 50,
      },
      {
        month: "2026-02",
        totalAmountYen: 3000,
        totalIncomeYen: 20000,
        expenseWidthPercent: 100,
      },
      {
        month: "2026-03",
        totalAmountYen: 0,
        totalIncomeYen: 30000,
        expenseWidthPercent: 0,
      },
    ]);
  });

  it("支出がすべて0円なら横棒の割合もすべて0にする", () => {
    const rows = buildYearlyMonthComparisonRows([
      { month: "2026-01", totalAmountYen: 0, totalIncomeYen: 10000 },
      { month: "2026-02", totalAmountYen: 0, totalIncomeYen: 0 },
    ]);

    expect(rows.map((row) => row.expenseWidthPercent)).toEqual([0, 0]);
  });

  it("月が空なら空の一覧を返す", () => {
    expect(buildYearlyMonthComparisonRows([])).toEqual([]);
  });
});
