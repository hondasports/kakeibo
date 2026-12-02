import { api } from "../../../../convex/_generated/api";
import { useMutation } from "convex/react";
import { validateCategoryFields } from "./categorySettingsModel";
import {
  applyCategoryServerError,
  type CategorySettingsActionState,
} from "./categorySettingsActionUtils";
import type { useCategoryEditForm } from "./useCategorySettingsForms";

type EditFormState = ReturnType<typeof useCategoryEditForm>;

/** カテゴリ更新の入力検証・保存・失敗記録を実行する。 */
export function useCategoryUpdateAction({
  editForm,
  currentGroupId,
  setSavingTarget,
  setError,
  setSnackbar,
  setLastFailedAction,
}: CategorySettingsActionState & { editForm: EditFormState }) {
  const updateCategory = useMutation(api.categories.mutations.updateCategory);

  const submitUpdate = async () => {
    if (editForm.editingId === null) return;
    const fieldErrors = validateCategoryFields({
      name: editForm.editName,
      color: editForm.editColor,
      description: editForm.editDescription,
    });
    editForm.setEditFieldErrors(fieldErrors);
    if (Object.values(fieldErrors).some(Boolean)) {
      return;
    }
    setSavingTarget(`edit-${editForm.editingId}`);
    setError("");
    try {
      await updateCategory({
        categoryId: editForm.editingId,
        name: editForm.editName,
        color: editForm.editColor,
        description: editForm.editDescription,
      });
      editForm.setEditingId(null);
      setSnackbar("カテゴリを更新しました");
      setLastFailedAction(null);
    } catch (caughtError) {
      setLastFailedAction({ kind: "update", groupId: currentGroupId });
      applyCategoryServerError(
        caughtError,
        "カテゴリを更新できませんでした。",
        editForm.setEditFieldErrors,
        setError,
      );
    } finally {
      setSavingTarget(null);
    }
  };

  const handleUpdate = async () => {
    await submitUpdate();
  };

  return { submitUpdate, handleUpdate };
}
