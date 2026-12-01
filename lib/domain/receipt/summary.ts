import { getSummaryCategory, type CategoryInfoMap } from "./summaryEntries";

export type CategorySummary = {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  totalAmountYen: number;
  count: number;
};

export function summarizeReceipts(receipts: Array<{ amountYen: number }>) {
  const count = receipts.length;
  const totalAmountYen = receipts.reduce((sum, r) => sum + r.amountYen, 0);
  return { count, totalAmountYen };
}

type CategorizedAmount = { categoryId: string; amountYen: number };

function totalExpensesByCategory(receipts: CategorizedAmount[]) {
  const totals = new Map<string, { totalAmountYen: number; count: number }>();
  for (const { categoryId, amountYen } of receipts) {
    const current = totals.get(categoryId);
    if (current) {
      current.totalAmountYen += amountYen;
      current.count++;
    } else {
      totals.set(categoryId, { totalAmountYen: amountYen, count: 1 });
    }
  }
  return totals;
}

export function summarizeByCategory(
  receipts: CategorizedAmount[],
  categoryInfoMap: CategoryInfoMap,
): CategorySummary[] {
  return Array.from(totalExpensesByCategory(receipts), ([categoryId, totals]) => ({
    ...getSummaryCategory(categoryId, categoryInfoMap),
    ...totals,
  })).sort((a, b) => b.totalAmountYen - a.totalAmountYen);
}
