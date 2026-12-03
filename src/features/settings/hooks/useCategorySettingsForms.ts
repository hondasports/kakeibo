import { useState } from "react";
import {
  DEFAULT_NEW_COLOR,
  type Category,
  type CategoryFieldErrors,
  type CategoryFieldValues,
} from "./categorySettingsModel";

/** 新規カテゴリフォームの入力状態を管理する。 */
export function useCategoryCreateForm() {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newColor, setNewColor] = useState<string>(DEFAULT_NEW_COLOR);
  const [createFieldErrors, setCreateFieldErrors] = useState<CategoryFieldErrors>({});

  const clearCreateFieldError = (field: keyof CategoryFieldErrors) => {
    setCreateFieldErrors((current) =>
      current[field] ? { ...current, [field]: undefined } : current,
    );
  };
  const resetCreateForm = () => {
    setNewName("");
    setNewDescription("");
    setNewColor(DEFAULT_NEW_COLOR);
    setIsCreateOpen(false);
  };

  return {
    clearCreateFieldError,
    createFieldErrors,
    isCreateOpen,
    newColor,
    newDescription,
    newName,
    resetCreateForm,
    setCreateFieldErrors,
    setIsCreateOpen,
    setNewColor,
    setNewDescription,
    setNewName,
  };
}

/** 既存カテゴリ編集フォームの入力状態を管理する。 */
export function useCategoryEditForm() {
  const [editingId, setEditingId] = useState<Category["_id"] | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editColor, setEditColor] = useState<string>(DEFAULT_NEW_COLOR);
  const [editBaseline, setEditBaseline] = useState<CategoryFieldValues | null>(null);
  const [editFieldErrors, setEditFieldErrors] = useState<CategoryFieldErrors>({});

  const beginEdit = (category: Category) => {
    setEditingId(category._id);
    setEditName(category.name);
    setEditDescription(category.description ?? "");
    setEditColor(category.color);
    setEditBaseline({
      name: category.name,
      color: category.color,
      description: category.description ?? "",
    });
    setEditFieldErrors({});
  };

  // 編集開始時の値と現在値が違うときだけ「未保存の変更がある」とみなす
  const editIsDirty =
    editingId !== null &&
    editBaseline !== null &&
    (editName !== editBaseline.name ||
      editColor !== editBaseline.color ||
      editDescription !== (editBaseline.description ?? ""));

  const clearEditFieldError = (field: keyof CategoryFieldErrors) => {
    setEditFieldErrors((current) =>
      current[field] ? { ...current, [field]: undefined } : current,
    );
  };

  return {
    beginEdit,
    clearEditFieldError,
    editBaseline,
    editDescription,
    editColor,
    editFieldErrors,
    editIsDirty,
    editName,
    editingId,
    setEditColor,
    setEditDescription,
    setEditFieldErrors,
    setEditName,
    setEditingId,
  };
}
