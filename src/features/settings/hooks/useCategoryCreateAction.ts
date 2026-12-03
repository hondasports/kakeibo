import { api } from "../../../../convex/_generated/api";
import { type FormEvent } from "react";
import { useMutation } from "convex/react";
import { validateCategoryFields } from "./categorySettingsModel";
import {
  applyCategoryServerError,
  type CategorySettingsActionState,
} from "./categorySettingsActionUtils";
import type { useCategoryCreateForm } from "./useCategorySettingsForms";

type CreateFormState = ReturnType<typeof useCategoryCreateForm>;

/** カテゴリ追加の入力検証・保存・失敗記録を実行する。 */
export function useCategoryCreateAction({
  createForm,
  currentGroupId,
  setSavingTarget,
  setError,
  setSnackbar,
  setLastFailedAction,
}: CategorySettingsActionState & { createForm: CreateFormState }) {
  const createCategory = useMutation(api.categories.mutations.createCategory);

  const submitCreate = async () => {
    const fieldErrors = validateCategoryFields({
      name: createForm.newName,
      color: createForm.newColor,
      description: createForm.newDescription,
    });
    createForm.setCreateFieldErrors(fieldErrors);
    if (Object.values(fieldErrors).some(Boolean)) {
      return;
    }
    setSavingTarget("create");
    setError("");
    try {
      await createCategory({
        name: createForm.newName,
        color: createForm.newColor,
        description: createForm.newDescription,
      });
      createForm.resetCreateForm();
      setSnackbar("カテゴリを追加しました");
      setLastFailedAction(null);
    } catch (caughtError) {
      setLastFailedAction({ kind: "create", groupId: currentGroupId });
      applyCategoryServerError(
        caughtError,
        "カテゴリを追加できませんでした。",
        createForm.setCreateFieldErrors,
        setError,
      );
    } finally {
      setSavingTarget(null);
    }
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    await submitCreate();
  };

  return { submitCreate, handleCreate };
}
