import { api } from "../../../../convex/_generated/api";
import { useQuery } from "convex/react";
import type { Category } from "./categorySettingsModel";
import { useCategorySettingsActions } from "./useCategorySettingsActions";
import { useCategoryCreateForm, useCategoryEditForm } from "./useCategorySettingsForms";

export { DEFAULT_NEW_COLOR } from "./categorySettingsModel";
export type { Category, CategoryFieldErrors } from "./categorySettingsModel";

/** カテゴリ設定画面の一覧取得・フォーム状態・保存操作を束ねる。 */
export function useCategorySettings() {
  const categories = useQuery(api.categories.queries.listForSettings, {
    allowUnavailable: true,
  }) as Category[] | undefined;
  const createForm = useCategoryCreateForm();
  const editForm = useCategoryEditForm();
  const currentGroupId = categories?.[0]?.groupId ?? null;
  const actions = useCategorySettingsActions({ currentGroupId, createForm, editForm });
  const beginEdit = (category: Category) => {
    editForm.beginEdit(category);
    actions.setError("");
  };

  return {
    beginEdit,
    canRetry: actions.canRetry,
    categories,
    createFieldErrors: createForm.createFieldErrors,
    editBaseline: editForm.editBaseline,
    editDescription: editForm.editDescription,
    editColor: editForm.editColor,
    editFieldErrors: editForm.editFieldErrors,
    editIsDirty: editForm.editIsDirty,
    editName: editForm.editName,
    editingId: editForm.editingId,
    error: actions.error,
    handleCreate: actions.handleCreate,
    handleDeactivate: actions.handleDeactivate,
    handleMoveCategory: actions.handleMoveCategory,
    handleReactivate: actions.handleReactivate,
    handleUpdate: actions.handleUpdate,
    isCreateOpen: createForm.isCreateOpen,
    newColor: createForm.newColor,
    newDescription: createForm.newDescription,
    newName: createForm.newName,
    retryLastFailed: actions.retryLastFailed,
    savingTarget: actions.savingTarget,
    setEditColor: editForm.setEditColor,
    setEditDescription: editForm.setEditDescription,
    setEditName: editForm.setEditName,
    setEditingId: editForm.setEditingId,
    setIsCreateOpen: createForm.setIsCreateOpen,
    setNewColor: createForm.setNewColor,
    setNewDescription: createForm.setNewDescription,
    setNewName: createForm.setNewName,
    setSnackbar: actions.setSnackbar,
    snackbar: actions.snackbar,
    clearCreateFieldError: createForm.clearCreateFieldError,
    clearEditFieldError: editForm.clearEditFieldError,
  };
}
