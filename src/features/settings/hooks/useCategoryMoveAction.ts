import { api } from "../../../../convex/_generated/api";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { CategoryMoveDirection } from "../../../../lib/domain/categories/category";
import { getErrorMessage } from "./categorySettingsModel";
import type { CategorySettingsActionState } from "./categorySettingsActionUtils";

/** カテゴリ並び替えの保存と失敗記録を実行する。 */
export function useCategoryMoveAction({
  currentGroupId,
  setSavingTarget,
  setError,
  setSnackbar,
  setLastFailedAction,
}: CategorySettingsActionState) {
  const moveCategory = useMutation(api.categories.mutations.moveCategory);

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

  return { submitMove, handleMoveCategory };
}
