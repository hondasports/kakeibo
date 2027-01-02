import { ConvexError } from "convex/values";
import type { Id } from "../../../../convex/_generated/dataModel";
import { designTokens } from "../../../designTokens";
import {
  MAX_CATEGORY_DESCRIPTION_LENGTH,
  MAX_CATEGORY_NAME_LENGTH,
  validateCategoryColor,
  validateCategoryDescription,
  validateCategoryName,
  type CategoryMoveDirection,
} from "../../../../lib/domain/categories/category";
import { MAX_CATEGORIES_PER_GROUP } from "../../../../lib/domain/categories/defaults";
import { getConvexErrorMessage } from "../../auth";

export type Category = {
  _id: Id<"categories">;
  groupId: Id<"groups">;
  name: string;
  description?: string;
  color: string;
  isActive: boolean;
  sortOrder: number;
};

export const DEFAULT_NEW_COLOR: string = designTokens.color.category.default;

export type CategoryFieldErrors = {
  name?: string;
  color?: string;
  description?: string;
};

export type CategoryFieldValues = {
  name: string;
  color: string;
  description?: string;
};

/** カテゴリ入力値を検証してフィールド別エラーを返す。 */
export function validateCategoryFields(values: CategoryFieldValues): CategoryFieldErrors {
  const errors: CategoryFieldErrors = {};
  const nameResult = validateCategoryName(values.name);
  if (!nameResult.success) {
    errors.name =
      nameResult.error === "empty"
        ? "カテゴリ名を入れると保存できます"
        : `カテゴリ名は ${MAX_CATEGORY_NAME_LENGTH} 文字まで入れられます`;
  }
  const colorResult = validateCategoryColor(values.color);
  if (!colorResult.success) {
    errors.color = "カテゴリ色は #RRGGBB の形で入れられます";
  }
  const descriptionResult = validateCategoryDescription(values.description);
  if (!descriptionResult.success) {
    errors.description = `AI分類ヒントは ${MAX_CATEGORY_DESCRIPTION_LENGTH} 文字まで入れられます`;
  }
  return errors;
}

const SERVER_FIELD_ERROR_PATTERNS: { field: keyof CategoryFieldErrors; pattern: RegExp }[] = [
  { field: "name", pattern: /category name/i },
  { field: "color", pattern: /category color/i },
  { field: "description", pattern: /category description/i },
];

/** サーバーの検証エラーから対応する入力フィールドを推定する。 */
export function serverErrorField(error: unknown): keyof CategoryFieldErrors | null {
  if (!(error instanceof ConvexError) || typeof error.data !== "string") return null;
  const serverMessage: string = error.data;
  const matched = SERVER_FIELD_ERROR_PATTERNS.find(({ pattern }) => pattern.test(serverMessage));
  return matched?.field ?? null;
}

export type FailedAction =
  | { kind: "create"; groupId: Id<"groups"> | null }
  | { kind: "update"; groupId: Id<"groups"> | null }
  | { kind: "deactivate"; categoryId: Id<"categories">; groupId: Id<"groups"> | null }
  | { kind: "reactivate"; categoryId: Id<"categories">; groupId: Id<"groups"> | null }
  | {
      kind: "move";
      categoryId: Id<"categories">;
      direction: CategoryMoveDirection;
      groupId: Id<"groups"> | null;
    };

export function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof ConvexError && error.data === "Category limit reached") {
    return `カテゴリは${MAX_CATEGORIES_PER_GROUP}件まで登録できます。`;
  }
  return getConvexErrorMessage(error, fallback);
}
