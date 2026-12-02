import { useState } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { ExpenseItemEntryErrors } from "../validation/expenseItems";
import type { ExpenseEntryPrefill } from "../types/prefill";
import {
  createEmptyExpenseItem,
  resolveEntryCategoryId,
  type EntryCategory,
} from "./expenseEntryModeModel";

export type ExpenseItemState = {
  categoryId: Id<"categories"> | "";
  amountYen: string;
  title: string;
  memo: string;
};

/** 支出明細行の値・エラー・行操作を管理する。 */
export function useExpenseEntryItemsState({
  categories,
  initialPrefill,
}: {
  categories: EntryCategory[];
  initialPrefill?: ExpenseEntryPrefill;
}) {
  const [items, setItems] = useState<ExpenseItemState[]>([
    createEmptyExpenseItem(
      resolveEntryCategoryId(
        initialPrefill?.categoryId as Id<"categories"> | "" | undefined,
        categories,
      ),
    ),
  ]);
  const [itemErrors, setItemErrors] = useState<ExpenseItemEntryErrors[]>([{}]);

  // ANALYSIS#1: categories が非同期ロードされたとき items[0].categoryId を更新
  const [prevCategories, setPrevCategories] = useState(categories);
  if (prevCategories !== categories) {
    setPrevCategories(categories);
    const firstCategoryId = categories[0]?._id ?? "";
    if (firstCategoryId) {
      setItems((prev) =>
        prev.map((item, i) =>
          i === 0 && !categories.some((category) => category._id === item.categoryId)
            ? { ...item, categoryId: firstCategoryId }
            : item,
        ),
      );
    }
  }

  const handleAddItem = () => {
    setItems((prev) => [...prev, createEmptyExpenseItem(categories[0]?._id ?? "")]);
    setItemErrors((prev) => [...prev, {}]);
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
    setItemErrors((prev) => prev.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: keyof ExpenseItemState, value: string) => {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
    setItemErrors((prev) =>
      prev.map((err, i) => (i === index ? { ...err, [field]: undefined } : err)),
    );
  };

  return {
    items,
    itemErrors,
    setItems,
    setItemErrors,
    handleAddItem,
    handleRemoveItem,
    handleItemChange,
  };
}
