import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { GroupDetail, GroupDetailMember } from "./useSystemAdminGroupDetail";

/** システム管理操作によるグループメンバー除外を管理する。 */
export function useSystemAdminMemberRemoval({
  groupId,
  detail,
  load,
  setSuccess,
}: {
  groupId: string | undefined;
  detail: GroupDetail | null | undefined;
  load: () => Promise<void>;
  setSuccess: (value: string) => void;
}) {
  const operate = useMutation(api.systemAdminMembership.systemAdminMembershipOperation);
  const [dialogMember, setDialogMember] = useState<GroupDetailMember | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [operationError, setOperationError] = useState<string>();

  const requestRemove = (member: GroupDetailMember) => {
    setOperationError(undefined);
    setDialogMember(member);
  };

  const cancelRemove = () => {
    if (confirming) return;
    setDialogMember(null);
    setOperationError(undefined);
  };

  const executeRemove = async (reason: string) => {
    if (!detail || !dialogMember || !dialogMember.userDocumentId || !groupId) return;
    setConfirming(true);
    setOperationError(undefined);
    try {
      await operate({
        targetUserId: dialogMember.userDocumentId as Id<"users">,
        operation: "remove",
        sourceGroupId: groupId as Id<"groups">,
        reason,
      });
      setDialogMember(null);
      setSuccess(
        `「${dialogMember.displayName ?? "ユーザー"}」を「${detail.name}」から外しました（監査ログに記録済み。家計データは変更していません）`,
      );
      await load();
    } catch (cause) {
      setOperationError(cause instanceof Error ? cause.message : "操作に失敗しました");
    } finally {
      setConfirming(false);
    }
  };

  return {
    cancelRemove,
    confirming,
    dialogMember,
    executeRemove,
    operationError,
    requestRemove,
  };
}
