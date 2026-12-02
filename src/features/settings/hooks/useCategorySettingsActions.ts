import { api } from "../../../../convex/_generated/api";
import { type FormEvent, useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { CategoryMoveDirection } from "../../../../lib/domain/categories/category";
import {
  getErrorMessage,
  serverErrorField,
  validateCategoryFields,
  type CategoryFieldErrors,
  type FailedAction,
} from "./categorySettingsModel";
import type { useCategoryCreateForm, useCategoryEditForm } from "./useCategorySettingsForms";

type CreateFormState = ReturnType<typeof useCategoryCreateForm>;
type EditFormState = ReturnType<typeof useCategoryEditForm>;

/** カテゴリ設定の保存系mutationと失敗リトライを管理する。 */
export function useCategorySettingsActions({
  currentGroupId,
  createForm,
  editForm,
}: {
  currentGroupId: Id<"groups"> | null;
  createForm: CreateFormState;
  editForm: EditFormState;
}) {
  const createCategory = useMutation(api.categories.mutations.createCategory);
  const updateCategory = useMutation(api.categories.mutations.updateCategory);
  const deactivateCategory = useMutation(api.categories.mutations.deactivateCategory);
  const reactivateCategory = useMutation(api.categories.mutations.reactivateCategory);
  const moveCategory = useMutation(api.categories.mutations.moveCategory);
  const [savingTarget, setSavingTarget] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [snackbar, setSnackbar] = useState("");
  const [lastFailedAction, setLastFailedAction] = useState<FailedAction | null>(null);

  // 再試行は失敗した時点のグループでのみ有効にする（グループ切替後の誤登録防止）
  const canRetry = lastFailedAction !== null && lastFailedAction.groupId === currentGroupId;

  const applyServerError = (
    caughtError: unknown,
    fallback: string,
    setFieldErrors: (errors: CategoryFieldErrors) => void,
  ) => {
    const message = getErrorMessage(caughtError, fallback);
    const field = serverErrorField(message);
    if (field !== null) {
      setFieldErrors({ [field]: message });
      return;
    }
    setError(message);
  };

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
      applyServerError(
        caughtError,
        "カテゴリを追加できませんでした。",
        createForm.setCreateFieldErrors,
      );
    } finally {
      setSavingTarget(null);
    }
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    await submitCreate();
  };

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
      applyServerError(
        caughtError,
        "カテゴリを更新できませんでした。",
        editForm.setEditFieldErrors,
      );
    } finally {
      setSavingTarget(null);
    }
  };

  const handleUpdate = async () => {
    await submitUpdate();
  };

  const submitMove = async (categoryId: Id<"categories">, direction: CategoryMoveDirection) => {
    setSavingTarget(`move-${categoryId}`);
    setError("");
    try {
      await moveCategory({ categoryId, direction });
      setSnackbar("並び順を更新しました");
      setLastFailedAction(null);
    } catch (caughtError) {
      setLastFailedAction({ kind: "move", categoryId, direction, groupId: currentGroupId });
      setError(getErrorMessage(caughtError, "並び順を変更できませんでした。"));
    } finally {
      setSavingTarget(null);
    }
  };

  const handleMoveCategory = async (
    categoryId: Id<"categories">,
    direction: CategoryMoveDirection,
  ) => {
    await submitMove(categoryId, direction);
  };

  const submitDeactivate = async (categoryId: Id<"categories">) => {
    setSavingTarget(`deactivate-${categoryId}`);
    setError("");
    try {
      await deactivateCategory({ categoryId });
      setSnackbar("カテゴリを無効化しました");
      setLastFailedAction(null);
    } catch (caughtError) {
      setLastFailedAction({ kind: "deactivate", categoryId, groupId: currentGroupId });
      setError(getErrorMessage(caughtError, "カテゴリを無効化できませんでした。"));
    } finally {
      setSavingTarget(null);
    }
  };

  const handleDeactivate = async (categoryId: Id<"categories">) => {
    await submitDeactivate(categoryId);
  };

  const submitReactivate = async (categoryId: Id<"categories">) => {
    setSavingTarget(`reactivate-${categoryId}`);
    setError("");
    try {
      await reactivateCategory({ categoryId });
      setSnackbar("カテゴリを有効化しました");
      setLastFailedAction(null);
    } catch (caughtError) {
      setLastFailedAction({ kind: "reactivate", categoryId, groupId: currentGroupId });
      setError(getErrorMessage(caughtError, "カテゴリを有効化できませんでした。"));
    } finally {
      setSavingTarget(null);
    }
  };

  const handleReactivate = async (categoryId: Id<"categories">) => {
    await submitReactivate(categoryId);
  };

  const retryLastFailed = async () => {
    if (lastFailedAction === null) return;
    switch (lastFailedAction.kind) {
      case "create":
        await submitCreate();
        break;
      case "update":
        await submitUpdate();
        break;
      case "deactivate":
        await submitDeactivate(lastFailedAction.categoryId);
        break;
      case "reactivate":
        await submitReactivate(lastFailedAction.categoryId);
        break;
      case "move":
        await submitMove(lastFailedAction.categoryId, lastFailedAction.direction);
        break;
    }
  };

  return {
    canRetry,
    error,
    handleCreate,
    handleDeactivate,
    handleMoveCategory,
    handleReactivate,
    handleUpdate,
    retryLastFailed,
    savingTarget,
    setError,
    setSnackbar,
    snackbar,
  };
}
