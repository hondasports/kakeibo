import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import {
  getSystemAdminWriteErrorMessage,
  isSystemAdminReverificationHint,
  SYSTEM_ADMIN_REVERIFICATION_GUIDANCE,
  useSystemAdminReverifiedAction,
} from "./useSystemAdminReverifiedAction";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { GroupDetailMember } from "./useSystemAdminGroupDetail";
import { resolveMemberLabel } from "../lib/memberLabel";

/** owner不在グループの復旧操作を管理する。 */
export function useSystemAdminOwnerlessRecovery({
  groupId,
  load,
  setSuccess,
}: {
  groupId: string | undefined;
  load: () => Promise<void>;
  setSuccess: (value: string) => void;
}) {
  const recoverOwnerless = useSystemAdminReverifiedAction(
    api.systemAdminWriteActions.recoverOwnerlessGroup,
  );
  const [recoveryTarget, setRecoveryTarget] = useState<GroupDetailMember | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [recoveryError, setRecoveryError] = useState("");

  const requestRecovery = (member: GroupDetailMember) => {
    setRecoveryTarget(member);
    setRecoveryError("");
  };

  const cancelRecovery = () => {
    if (recovering) return;
    setRecoveryTarget(null);
  };

  const executeRecovery = async (reason: string) => {
    if (!groupId || !recoveryTarget?.userDocumentId) return;
    setRecovering(true);
    setRecoveryError("");
    try {
      const result: unknown = await recoverOwnerless({
        groupId: groupId as Id<"groups">,
        targetUserId: recoveryTarget.userDocumentId as Id<"users">,
        reason,
      });
      if (isSystemAdminReverificationHint(result)) {
        setRecoveryError(SYSTEM_ADMIN_REVERIFICATION_GUIDANCE);
        return;
      }
      setRecoveryTarget(null);
      setSuccess(
        `「${resolveMemberLabel(recoveryTarget)}」をownerへ復旧しました（監査ログに記録済み）`,
      );
      await load();
    } catch (cause) {
      setRecoveryError(getSystemAdminWriteErrorMessage(cause, "復旧に失敗しました"));
    } finally {
      setRecovering(false);
    }
  };

  return {
    cancelRecovery,
    executeRecovery,
    recovering,
    recoveryError,
    recoveryTarget,
    requestRecovery,
  };
}
