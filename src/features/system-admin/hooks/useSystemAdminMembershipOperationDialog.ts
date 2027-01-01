import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import {
  getSystemAdminWriteErrorMessage,
  isSystemAdminReverificationHint,
  SYSTEM_ADMIN_REVERIFICATION_GUIDANCE,
  useSystemAdminReverifiedAction,
} from "./useSystemAdminReverifiedAction";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { MembershipOperation } from "../../../../lib/domain/systemAdmin/membershipOperation";
import type { MembershipDialogGroup } from "../components/SystemAdminMembershipChangeDialog";
import type { UserDetail } from "./useSystemAdminUserDetailData";
import { resolveUserDisplayLabel } from "../../../../lib/domain/users/displayName";

type DialogState = {
  operation: MembershipOperation;
  sourceGroup?: MembershipDialogGroup;
  targetGroup?: MembershipDialogGroup;
} | null;

/** 操作種別ごとの成功メッセージを組み立てる。 */
function buildMembershipOperationSuccessMessage(
  operation: MembershipOperation,
  detail: UserDetail,
  dialog: NonNullable<DialogState>,
) {
  const userName = resolveUserDisplayLabel(detail, detail.userId);
  const groupName = dialog.targetGroup?.name ?? dialog.sourceGroup?.name ?? "グループ";
  const sourceName = dialog.sourceGroup?.name ?? "グループ";
  const targetName = dialog.targetGroup?.name ?? "グループ";
  const messageByOperation: Record<MembershipOperation, string> = {
    add: `「${userName}」を「${groupName}」に追加しました`,
    remove: `「${userName}」を「${groupName}」から解除しました`,
    transfer: `「${userName}」を「${sourceName}」から「${targetName}」へ移動しました`,
    set_active: `「${userName}」のactiveグループを「${groupName}」に設定しました`,
    clear_active: `「${userName}」のactiveグループを解除しました`,
  };
  return `${messageByOperation[operation]}（監査ログに記録済み）`;
}

/** メンバーシップ操作ダイアログの状態・確認・実行を管理する。 */
export function useSystemAdminMembershipOperationDialog({
  detail,
  load,
}: {
  detail: UserDetail | null | undefined;
  load: () => Promise<void>;
}) {
  const operate = useSystemAdminReverifiedAction(
    api.systemAdminWriteActions.systemAdminMembershipOperation,
  );
  const [selectedSource, setSelectedSource] = useState<MembershipDialogGroup | undefined>();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [confirming, setConfirming] = useState(false);
  const [operationError, setOperationError] = useState<string>();
  const [success, setSuccess] = useState("");

  const selectSource = (source: MembershipDialogGroup) => {
    setSelectedSource((current) => (current?.id === source.id ? undefined : source));
  };

  const requestOperation = (
    operation: MembershipOperation,
    sourceGroup?: MembershipDialogGroup,
    targetGroup?: MembershipDialogGroup,
  ) => {
    setDialog({ operation, sourceGroup, targetGroup });
    setOperationError(undefined);
  };

  const cancelDialog = () => {
    if (confirming) return;
    setDialog(null);
    setOperationError(undefined);
  };

  const executeOperation = async (reason: string) => {
    if (!detail || !dialog) return;
    setConfirming(true);
    setOperationError(undefined);
    try {
      const result: unknown = await operate({
        targetUserId: detail.id as Id<"users">,
        operation: dialog.operation,
        sourceGroupId: dialog.sourceGroup?.id as Id<"groups"> | undefined,
        targetGroupId: dialog.targetGroup?.id as Id<"groups"> | undefined,
        reason,
      });
      if (isSystemAdminReverificationHint(result)) {
        setOperationError(SYSTEM_ADMIN_REVERIFICATION_GUIDANCE);
        return;
      }
      setDialog(null);
      setSelectedSource(undefined);
      setSuccess(buildMembershipOperationSuccessMessage(dialog.operation, detail, dialog));
      await load();
    } catch (cause) {
      setOperationError(getSystemAdminWriteErrorMessage(cause, "操作に失敗しました"));
    } finally {
      setConfirming(false);
    }
  };

  return {
    success,
    setSuccess,
    selectedSource,
    selectSource,
    dialog,
    confirming,
    operationError,
    requestOperation,
    cancelDialog,
    executeOperation,
  };
}
