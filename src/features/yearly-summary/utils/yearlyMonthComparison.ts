export type YearlyMonthComparisonSource = {
  month: string;
  totalAmountYen: number;
  totalIncomeYen: number;
};

export type YearlyMonthComparisonRow = YearlyMonthComparisonSource & {
  expenseWidthPercent: number;
};

export function buildYearlyMonthComparisonRows(
  months: readonly YearlyMonthComparisonSource[],
): YearlyMonthComparisonRow[] {
  const maxExpenseYen = months.reduce(
    (currentMax, month) => Math.max(currentMax, month.totalAmountYen, 0),
    0,
  );

  return months.map((month) => ({
    ...month,
    expenseWidthPercent:
      maxExpenseYen > 0 ? (Math.max(month.totalAmountYen, 0) / maxExpenseYen) * 100 : 0,
  }));
}
