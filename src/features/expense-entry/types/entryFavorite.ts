import type { EntryFavoriteFields } from "../../../../lib/domain/entryFavorites/entryFavorite";

/** 入力画面のお気に入り表示に必要な項目。 */
export type ExpenseEntryFavoriteListItem = Pick<
  EntryFavoriteFields,
  "id" | "title" | "categoryId" | "amountYen" | "memo"
>;
