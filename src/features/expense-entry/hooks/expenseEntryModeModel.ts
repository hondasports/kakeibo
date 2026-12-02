import type { Id } from "../../../../convex/_generated/dataModel";
import type { ExpenseItemState } from "./useExpenseEntryMode";

export type EntryCategory = { _id: Id<"categories">; name: string; color: string };

/**
 * カテゴリの初期値を返す。引き継ぎたいカテゴリが一覧にあればそれを、
 * 無ければ先頭カテゴリを返す（docs/ui-ux-design.md §6.4・§6.6）。
 */
export function resolveEntryCategoryId(
  preferred: Id<"categories"> | "" | undefined,
  categories: EntryCategory[],
): Id<"categories"> | "" {
  if (preferred && categories.some((category) => category._id === preferred)) {
    return preferred;
  }
  return categories[0]?._id ?? "";
}

/** 空の明細入力行を作る。 */
export function createEmptyExpenseItem(categoryId: Id<"categories"> | ""): ExpenseItemState {
  return { categoryId, amountYen: "", title: "", memo: "" };
}
