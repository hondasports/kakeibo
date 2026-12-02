import { useState } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { FailedAction } from "./categorySettingsModel";
import { useCategoryActiveActions } from "./useCategoryActiveActions";
import { useCategoryCreateAction } from "./useCategoryCreateAction";
import { useCategoryMoveAction } from "./useCategoryMoveAction";
import { useCategoryUpdateAction } from "./useCategoryUpdateAction";
import type { useCategoryCreateForm, useCategoryEditForm } from "./useCategorySettingsForms";

type CreateFormState = ReturnType<typeof useCategoryCreateForm>;
type EditFormState = ReturnType<typeof useCategoryEditForm>;

/** カテゴリ設定の保存系操作と失敗リトライを束ねる。 */
export function useCategorySettingsActions({
  currentGroupId,
  createForm,
  editForm,
}: {
  currentGroupId: Id<"groups"> | null;
  createForm: CreateFormState;
  editForm: EditFormState;
}) {
  const [savingTarget, setSavingTarget] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [snackbar, setSnackbar] = useState("");
  const [lastFailedAction, setLastFailedAction] = useState<FailedAction | null>(null);
  const actionState = {
    currentGroupId,
    setSavingTarget,
    setError,
    setSnackbar,
    setLastFailedAction,
  };
  const createAction = useCategoryCreateAction({ ...actionState, createForm });
  const updateAction = useCategoryUpdateAction({ ...actionState, editForm });
  const moveAction = useCategoryMoveAction(actionState);
  const activeActions = useCategoryActiveActions(actionState);

  // 再試行は失敗した時点のグループでのみ有効にする（グループ切替後の誤登録防止）
  const canRetry = lastFailedAction !== null && lastFailedAction.groupId === currentGroupId;

  const retryLastFailed = async () => {
    if (lastFailedAction === null) return;
    switch (lastFailedAction.kind) {
      case "create":
        await createAction.submitCreate();
        break;
      case "update":
        await updateAction.submitUpdate();
        break;
      case "deactivate":
        await activeActions.submitDeactivate(lastFailedAction.categoryId);
        break;
      case "reactivate":
        await activeActions.submitReactivate(lastFailedAction.categoryId);
        break;
      case "move":
        await moveAction.submitMove(lastFailedAction.categoryId, lastFailedAction.direction);
        break;
    }
  };

  return {
    canRetry,
    error,
    handleCreate: createAction.handleCreate,
    handleDeactivate: activeActions.handleDeactivate,
    handleMoveCategory: moveAction.handleMoveCategory,
    handleReactivate: activeActions.handleReactivate,
    handleUpdate: updateAction.handleUpdate,
    retryLastFailed,
    savingTarget,
    setError,
    setSnackbar,
    snackbar,
  };
}
