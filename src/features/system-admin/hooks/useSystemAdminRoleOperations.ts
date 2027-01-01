import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import {
  getSystemAdminWriteErrorMessage,
  isSystemAdminReverificationHint,
  SYSTEM_ADMIN_REVERIFICATION_GUIDANCE,
  useSystemAdminReverifiedAction,
} from "./useSystemAdminReverifiedAction";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { GroupRole } from "../../../../lib/domain/groups/role";
import { displayLabel, groupRoleLabels } from "../lib/displayLabels";
import type { GroupDetailMember } from "./useSystemAdminGroupDetail";
import type { SystemAdminRoleOperationKind } from "../lib/roleOperationKind";
import { resolveMemberLabel } from "../lib/memberLabel";

type RoleOperation = SystemAdminRoleOperationKind;

/** UIの操作種別をConvex mutationの操作名へ変換する。 */
function toRoleMutationOperation(operation: RoleOperation): "change_role" | "transfer_owner" {
  return operation === "role_change" ? "change_role" : "transfer_owner";
}

/** role操作mutationの引数を組み立てる。 */
function buildRoleOperationMutationArgs({
  groupId,
  roleTarget,
  roleOperation,
  roleSource,
  roleNewRole,
  reason,
}: {
  groupId: string;
  roleTarget: GroupDetailMember;
  roleOperation: RoleOperation;
  roleSource: GroupDetailMember | null;
  roleNewRole: GroupRole | undefined;
  reason: string;
}) {
  return {
    operation: toRoleMutationOperation(roleOperation),
    groupId: groupId as Id<"groups">,
    targetUserId: roleTarget.userDocumentId as Id<"users">,
    sourceOwnerUserId: roleSource?.userDocumentId as Id<"users"> | undefined,
    newRole: roleNewRole,
    reason,
  };
}

/** role操作の完了メッセージを組み立てる。 */
function buildRoleOperationSuccessMessage({
  roleOperation,
  roleSource,
  roleTarget,
  roleNewRole,
}: {
  roleOperation: RoleOperation;
  roleSource: GroupDetailMember | null;
  roleTarget: GroupDetailMember;
  roleNewRole: GroupRole | undefined;
}) {
  return roleOperation === "owner_transfer"
    ? `「${resolveMemberLabel(roleSource ?? {})}」から「${resolveMemberLabel(roleTarget)}」へownerを付け替えました（監査ログに記録済み）`
    : `「${resolveMemberLabel(roleTarget)}」のroleを${displayLabel(groupRoleLabels, roleNewRole ?? "member")}に変更しました（監査ログに記録済み）`;
}

/** システム管理操作によるrole変更とowner譲渡を管理する。 */
export function useSystemAdminRoleOperations({
  groupId,
  load,
  setSuccess,
}: {
  groupId: string | undefined;
  load: () => Promise<void>;
  setSuccess: (value: string) => void;
}) {
  const roleOperate = useSystemAdminReverifiedAction(
    api.systemAdminWriteActions.systemAdminRoleOperation,
  );
  const [roleTarget, setRoleTarget] = useState<GroupDetailMember | null>(null);
  const [roleOperation, setRoleOperation] = useState<RoleOperation | null>(null);
  const [roleNewRole, setRoleNewRole] = useState<GroupRole>();
  const [roleSource, setRoleSource] = useState<GroupDetailMember | null>(null);
  const [roleError, setRoleError] = useState("");
  const [roleSaving, setRoleSaving] = useState(false);

  const requestRoleChange = (
    member: GroupDetailMember,
    operation: RoleOperation,
    newRole?: GroupRole,
  ) => {
    setRoleTarget(member);
    setRoleOperation(operation);
    setRoleNewRole(newRole);
    setRoleSource(null);
    setRoleError("");
  };

  const selectRoleSource = (member: GroupDetailMember) => {
    setRoleSource(member);
  };

  const cancelRoleOperation = () => {
    if (roleSaving) return;
    setRoleTarget(null);
  };

  const executeRoleOperation = async (reason: string) => {
    if (!groupId || !roleTarget?.userDocumentId || !roleOperation) return;
    setRoleSaving(true);
    setRoleError("");
    try {
      const result: unknown = await roleOperate(
        buildRoleOperationMutationArgs({
          groupId,
          roleTarget,
          roleOperation,
          roleSource,
          roleNewRole,
          reason,
        }),
      );
      if (isSystemAdminReverificationHint(result)) {
        setRoleError(SYSTEM_ADMIN_REVERIFICATION_GUIDANCE);
        return;
      }
      setRoleTarget(null);
      setSuccess(
        buildRoleOperationSuccessMessage({
          roleOperation,
          roleSource,
          roleTarget,
          roleNewRole,
        }),
      );
      await load();
    } catch (cause) {
      setRoleError(getSystemAdminWriteErrorMessage(cause, "role変更に失敗しました"));
    } finally {
      setRoleSaving(false);
    }
  };

  return {
    cancelRoleOperation,
    executeRoleOperation,
    requestRoleChange,
    roleError,
    roleNewRole,
    roleOperation,
    roleSaving,
    roleSource,
    roleTarget,
    selectRoleSource,
  };
}
