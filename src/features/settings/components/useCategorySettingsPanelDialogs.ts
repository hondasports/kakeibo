import { useState } from "react";
import type { Category, useCategorySettings } from "../hooks/useCategorySettings";

type Settings = Pick<
  ReturnType<typeof useCategorySettings>,
  | "beginEdit"
  | "editBaseline"
  | "editIsDirty"
  | "editingId"
  | "handleDeactivate"
  | "savingTarget"
  | "setEditingId"
>;

/** カテゴリ無効化と未保存破棄の確認ダイアログ状態を管理する。 */
export function useCategorySettingsPanelDialogs(settings: Settings) {
  const [pendingDeactivate, setPendingDeactivate] = useState<Category | null>(null);
  const [pendingDiscard, setPendingDiscard] = useState<
    { kind: "close" } | { kind: "switch"; target: Category } | null
  >(null);
  const deactivateConfirming =
    pendingDeactivate !== null && settings.savingTarget === `deactivate-${pendingDeactivate._id}`;

  const handleConfirmDeactivate = async () => {
    if (pendingDeactivate === null) return;
    const categoryId = pendingDeactivate._id;
    await settings.handleDeactivate(categoryId);
    setPendingDeactivate(null);
  };

  // 未保存の変更があるときは、別カテゴリへの切替やフォームを閉じる前に破棄の確認を挟む
  const handleRequestBeginEdit = (category: Category) => {
    if (
      settings.editingId !== null &&
      settings.editingId !== category._id &&
      settings.editIsDirty
    ) {
      setPendingDiscard({ kind: "switch", target: category });
      return;
    }
    settings.beginEdit(category);
  };

  const handleRequestCancelEdit = () => {
    if (settings.editIsDirty) {
      setPendingDiscard({ kind: "close" });
      return;
    }
    settings.setEditingId(null);
  };

  const handleConfirmDiscard = () => {
    if (pendingDiscard === null) return;
    if (pendingDiscard.kind === "switch") {
      settings.beginEdit(pendingDiscard.target);
    } else {
      settings.setEditingId(null);
    }
    setPendingDiscard(null);
  };

  const discardDescription =
    pendingDiscard?.kind === "switch"
      ? `「${settings.editBaseline?.name ?? ""}」の変更は保存されていません。破棄して「${pendingDiscard.target.name}」の編集に切り替えますか？`
      : `「${settings.editBaseline?.name ?? ""}」の変更は保存されていません。破棄して編集を終了しますか？`;

  return {
    pendingDeactivate,
    pendingDiscard,
    deactivateConfirming,
    discardDescription,
    setPendingDeactivate,
    setPendingDiscard,
    handleConfirmDeactivate,
    handleRequestBeginEdit,
    handleRequestCancelEdit,
    handleConfirmDiscard,
  };
}
