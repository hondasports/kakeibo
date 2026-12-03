import { api } from "../../../../convex/_generated/api";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { getErrorMessage, type FailedAction } from "./categorySettingsModel";
import type { CategorySettingsActionState } from "./categorySettingsActionUtils";

type ActiveActionKind = Extract<FailedAction["kind"], "deactivate" | "reactivate">;

/** 有効化・無効化の1操作を実行し、失敗を記録する。 */
async function submitCategoryActiveAction({
  kind,
  categoryId,
  mutate,
  currentGroupId,
  setSavingTarget,
  setError,
  setSnackbar,
  setLastFailedAction,
}: CategorySettingsActionState & {
  kind: ActiveActionKind;
  categoryId: Id<"categories">;
  mutate: (args: { categoryId: Id<"categories"> }) => Promise<unknown>;
}) {
  setSavingTarget(`${kind}-${categoryId}`);
  setError("");
  try {
    await mutate({ categoryId });
    setSnackbar(kind === "deactivate" ? "カテゴリを無効化しました" : "カテゴリを有効化しました");
    setLastFailedAction(null);
  } catch (caughtError) {
    setLastFailedAction({ kind, categoryId, groupId: currentGroupId });
    setError(
      getErrorMessage(
        caughtError,
        kind === "deactivate"
          ? "カテゴリを無効化できませんでした。"
          : "カテゴリを有効化できませんでした。",
      ),
    );
  } finally {
    setSavingTarget(null);
  }
}

/** カテゴリ有効化・無効化の保存と失敗記録を実行する。 */
export function useCategoryActiveActions(state: CategorySettingsActionState) {
  const deactivateCategory = useMutation(api.categories.mutations.deactivateCategory);
  const reactivateCategory = useMutation(api.categories.mutations.reactivateCategory);

  const submitDeactivate = async (categoryId: Id<"categories">) => {
    await submitCategoryActiveAction({
      ...state,
      kind: "deactivate",
      categoryId,
      mutate: deactivateCategory,
    });
  };

  const submitReactivate = async (categoryId: Id<"categories">) => {
    await submitCategoryActiveAction({
      ...state,
      kind: "reactivate",
      categoryId,
      mutate: reactivateCategory,
    });
  };

  const handleDeactivate = async (categoryId: Id<"categories">) => {
    await submitDeactivate(categoryId);
  };

  const handleReactivate = async (categoryId: Id<"categories">) => {
    await submitReactivate(categoryId);
  };

  return { submitDeactivate, submitReactivate, handleDeactivate, handleReactivate };
}
