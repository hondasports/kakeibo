import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { GroupRole } from "../../../../lib/domain/groups/role";
import { displayLabel, groupRoleLabels } from "../lib/displayLabels";
import type { GroupDetailMember } from "./useSystemAdminGroupDetail";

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
  const roleOperate = useMutation(api.systemAdminRoleOperations.systemAdminRoleOperation);
  const [roleTarget, setRoleTarget] = useState<GroupDetailMember | null>(null);
  const [roleOperation, setRoleOperation] = useState<"role_change" | "owner_transfer" | null>(null);
  const [roleNewRole, setRoleNewRole] = useState<GroupRole>();
  const [roleSource, setRoleSource] = useState<GroupDetailMember | null>(null);
  const [roleError, setRoleError] = useState("");
  const [roleSaving, setRoleSaving] = useState(false);

  const requestRoleChange = (
    member: GroupDetailMember,
    operation: "role_change" | "owner_transfer",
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
      await roleOperate({
        operation: roleOperation === "role_change" ? "change_role" : "transfer_owner",
        groupId: groupId as Id<"groups">,
        targetUserId: roleTarget.userDocumentId as Id<"users">,
        sourceOwnerUserId: roleSource?.userDocumentId as Id<"users"> | undefined,
        newRole: roleNewRole,
        reason,
      });
      setRoleTarget(null);
      setSuccess(
        roleOperation === "owner_transfer"
          ? `「${roleSource?.displayName ?? "ユーザー"}」から「${roleTarget.displayName ?? "ユーザー"}」へownerを付け替えました（監査ログに記録済み）`
          : `「${roleTarget.displayName ?? "ユーザー"}」のroleを${displayLabel(groupRoleLabels, roleNewRole ?? "member")}に変更しました（監査ログに記録済み）`,
      );
      await load();
    } catch (cause) {
      setRoleError(cause instanceof Error ? cause.message : "role変更に失敗しました");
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
