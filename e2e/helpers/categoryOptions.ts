import { DEFAULT_CATEGORIES } from "../../lib/domain/categories/defaults";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const DEFAULT_CATEGORY_OPTION_COUNT = DEFAULT_CATEGORIES.length;

export const DEFAULT_CATEGORY_OPTION_NAME_PATTERN = new RegExp(
  `^(?:${DEFAULT_CATEGORIES.map((category) => escapeRegExp(category.name)).join("|")})(?: 選択中)?$`,
);
