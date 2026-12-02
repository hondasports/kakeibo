import { api } from "../../../../convex/_generated/api";
import { useQuery } from "convex/react";
import { UNCATEGORIZED_CATEGORY_ID } from "../../../../lib/domain/expenseSearch/filter";

/** 検索条件のカテゴリ表示名と選択肢を解決する。 */
export function useExpenseSearchCategories(categoryId: string) {
  const categoriesQuery = useQuery(api.categories.queries.listActive);
  const categories = Array.isArray(categoriesQuery) ? categoriesQuery : [];
  // チップ表示用に無効化済みを含むカテゴリを引く。未指定のときは発行しない。
  const allCategoriesQuery = useQuery(
    api.categories.queries.listForSettings,
    categoryId ? {} : "skip",
  );
  const allCategories = Array.isArray(allCategoriesQuery) ? allCategoriesQuery : [];

  // まず有効カテゴリ（listActive）で解決し、無効化済みかの判定だけ listForSettings に頼る。
  // どちらの結果も来ていない間は「読み込み中」として「指定」と区別する。
  const activeCategory = categories.find((category) => category._id === categoryId);
  const appliedCategory =
    activeCategory ?? allCategories.find((category) => category._id === categoryId);
  const categoryLabel =
    categoryId === UNCATEGORIZED_CATEGORY_ID
      ? "未分類"
      : appliedCategory
        ? appliedCategory.isActive === false
          ? `${appliedCategory.name}（無効化済み）`
          : appliedCategory.name
        : categoryId && allCategoriesQuery === undefined
          ? "読み込み中"
          : undefined;

  return { categories, categoryLabel };
}
