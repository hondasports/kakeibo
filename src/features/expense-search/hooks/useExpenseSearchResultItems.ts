import { useMemo } from "react";
import type { ExpenseSearchReceipt } from "../../../../lib/convex/expenseSearch/searchExpenses";
import { toIncomeItem, toReceiptItem } from "../lib/expenseSearchItems";

/** 検索結果を支出一覧と収入一覧の表示モデルへ分ける。 */
export function useExpenseSearchResultItems(loadedItems: ExpenseSearchReceipt[]) {
  const expenseItems = useMemo(
    () => loadedItems.filter((item) => item.type === "expense").map(toReceiptItem),
    [loadedItems],
  );
  const incomeItems = useMemo(
    () => loadedItems.filter((item) => item.type === "income").map(toIncomeItem),
    [loadedItems],
  );

  return { expenseItems, incomeItems };
}
