import { Dialog, DialogTitle } from "@mui/material";
import type { GroupRole } from "../../../../lib/domain/groups/role";
import type { MembershipOperation } from "../../../../lib/domain/systemAdmin/membershipOperation";
import { useMembershipChangeReason } from "./useMembershipChangeReason";
import {
  MembershipChangeActions,
  MembershipChangeDialogContent,
} from "./SystemAdminMembershipChangeDialogSections";
import { describeMember } from "../lib/memberLabel";

export type SystemAdminRoleOperation = MembershipOperation | "role_change" | "owner_transfer";

export type MembershipDialogGroup = { id: string; name: string; status?: string };

type Props = {
  open: boolean;
  operation: SystemAdminRoleOperation;
  target: {
    id: string;
    displayName: string;
    email: string | null;
    activeGroupId: string | null;
  } | null;
  sourceGroup?: MembershipDialogGroup;
  targetGroup?: MembershipDialogGroup;
  environment: string;
  confirming: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
  currentRole?: GroupRole;
  newRole?: GroupRole;
  sourceUser?: { id: string; displayName: string; email: string | null };
};

const labels: Record<SystemAdminRoleOperation, string> = {
  add: "グループに追加",
  remove: "グループから外す",
  transfer: "別グループへ移動",
  set_active: "activeグループに設定",
  clear_active: "activeグループを解除",
  role_change: "権限変更",
  owner_transfer: "owner付替え",
};

/** 操作種別に対応する実行ボタンのラベルを返す。 */
function getMembershipActionLabel(operation: SystemAdminRoleOperation, newRole?: GroupRole) {
  if (operation !== "role_change") return labels[operation];
  return newRole === "owner" ? "ownerへ昇格" : "memberへ変更";
}

/** system adminの所属変更内容と理由を確認するダイアログを表示する。 */
export function SystemAdminMembershipChangeDialog({
  open,
  operation,
  target,
  sourceGroup,
  targetGroup,
  environment,
  confirming,
  error,
  onCancel,
  onConfirm,
  currentRole,
  newRole,
  sourceUser,
}: Props) {
  const contextKey = `${open}:${operation}:${target?.id ?? ""}:${sourceGroup?.id ?? ""}:${targetGroup?.id ?? ""}`;
  const reasonState = useMembershipChangeReason(contextKey, open);
  const titleId = "system-admin-membership-dialog-title";
  const descriptionId = "system-admin-membership-dialog-description";
  const helperId = "system-admin-membership-reason-helper";
  const actionLabel = getMembershipActionLabel(operation, newRole);
  const subject = target ? describeMember(target) : "対象ユーザー";

  return (
    <Dialog
      aria-describedby={descriptionId}
      aria-labelledby={titleId}
      fullWidth
      maxWidth="sm"
      onClose={confirming ? undefined : onCancel}
      open={open}
    >
      <DialogTitle id={titleId}>{actionLabel}を確認</DialogTitle>
      <MembershipChangeDialogContent
        actionLabel={actionLabel}
        confirming={confirming}
        currentRole={currentRole}
        descriptionId={descriptionId}
        environment={environment}
        error={error}
        helperId={helperId}
        newRole={newRole}
        operation={operation}
        reasonState={reasonState}
        sourceGroup={sourceGroup}
        sourceUser={sourceUser}
        subject={subject}
        target={target}
        targetGroup={targetGroup}
      />
      <MembershipChangeActions
        confirming={confirming}
        onCancel={onCancel}
        onConfirm={onConfirm}
        operation={operation}
        reasonState={reasonState}
        target={target}
      />
    </Dialog>
  );
}
