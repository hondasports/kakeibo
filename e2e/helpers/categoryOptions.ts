import { DEFAULT_CATEGORIES } from "../../lib/domain/categories/defaults";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const DEFAULT_CATEGORY_OPTIONS = DEFAULT_CATEGORIES.map((category) => ({
  name: category.name,
  namePattern: new RegExp(`^${escapeRegExp(category.name)}(?: 選択中)?$`),
}));
