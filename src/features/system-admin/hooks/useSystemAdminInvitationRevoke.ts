import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import {
  getSystemAdminWriteErrorMessage,
  isSystemAdminReverificationHint,
  SYSTEM_ADMIN_REVERIFICATION_GUIDANCE,
  useSystemAdminReverifiedAction,
} from "./useSystemAdminReverifiedAction";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { GroupDetailInvitation } from "./useSystemAdminGroupDetail";

/** システム管理操作によるpending招待取消を管理する。 */
export function useSystemAdminInvitationRevoke({
  groupId,
  load,
  setSuccess,
}: {
  groupId: string | undefined;
  load: () => Promise<void>;
  setSuccess: (value: string) => void;
}) {
  const revokeInvitation = useSystemAdminReverifiedAction(
    api.systemAdminPendingInvitationAction.systemAdminPendingInvitationRevoke,
  );
  const [invitationTarget, setInvitationTarget] = useState<GroupDetailInvitation | null>(null);
  const [invitationSaving, setInvitationSaving] = useState(false);
  const [invitationError, setInvitationError] = useState("");

  const requestRevokeInvitation = (invitation: GroupDetailInvitation) => {
    setInvitationTarget(invitation);
    setInvitationError("");
  };

  const cancelRevokeInvitation = () => {
    if (invitationSaving) return;
    setInvitationTarget(null);
  };

  const executeRevokeInvitation = async (reason: string) => {
    if (!groupId || !invitationTarget) return;
    setInvitationSaving(true);
    setInvitationError("");
    try {
      const result: unknown = await revokeInvitation({
        groupId: groupId as Id<"groups">,
        invitationId: invitationTarget.id as Id<"groupInvitations">,
        reason,
      });
      if (isSystemAdminReverificationHint(result)) {
        setInvitationError(SYSTEM_ADMIN_REVERIFICATION_GUIDANCE);
        return;
      }
      setInvitationTarget(null);
      setSuccess(
        `「${invitationTarget.email}」への招待を取り消しました（監査ログに記録済み。ユーザーや家計データは変更していません）`,
      );
      await load();
    } catch (cause) {
      setInvitationError(getSystemAdminWriteErrorMessage(cause, "pending招待の取消に失敗しました"));
    } finally {
      setInvitationSaving(false);
    }
  };

  return {
    cancelRevokeInvitation,
    executeRevokeInvitation,
    invitationError,
    invitationSaving,
    invitationTarget,
    requestRevokeInvitation,
  };
}
