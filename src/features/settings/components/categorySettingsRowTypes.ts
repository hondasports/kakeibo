import type { Category, CategoryFieldErrors } from "../hooks/useCategorySettings";
import type { CategoryMoveDirection } from "../../../../lib/domain/categories/category";

export type CategorySettingsRowProps = {
  canMoveDown: boolean;
  canMoveUp: boolean;
  category: Category;
  clearEditFieldError: (field: keyof CategoryFieldErrors) => void;
  editColor: string;
  editDescription: string;
  editFieldErrors: CategoryFieldErrors;
  editIsDirty: boolean;
  editName: string;
  isEditing: boolean;
  onMove: (category: Category, direction: CategoryMoveDirection) => void;
  onBeginEdit: (category: Category) => void;
  onCancelEdit: () => void;
  onEditColorChange: (color: string) => void;
  onEditDescriptionChange: (description: string) => void;
  onEditNameChange: (name: string) => void;
  onReactivate: (categoryId: Category["_id"]) => void;
  onRequestDeactivate: (category: Category) => void;
  onUpdate: () => void;
  savingTarget: string | null;
};
