import {
  Button,
  CircularProgress,
  DialogActions,
  DialogContent,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { MAX_REASON_LENGTH } from "../../../../lib/domain/systemAdmin/reason";
import type { GroupRole } from "../../../../lib/domain/groups/role";
import { SystemAdminEnvironmentNotice } from "./SystemAdminEnvironmentNotice";
import { displayLabel, groupRoleLabels } from "../lib/displayLabels";
import type {
  SystemAdminRoleOperation,
  MembershipDialogGroup,
} from "./SystemAdminMembershipChangeDialog";
import type { useSystemAdminActionReason } from "./useSystemAdminActionReason";

type TargetUser = {
  id: string;
  displayName: string;
  email: string | null;
  activeGroupId: string | null;
} | null;

type ReasonState = ReturnType<typeof useSystemAdminActionReason>;

type MembershipOperationDescriptionProps = {
  currentRole?: GroupRole;
  newRole?: GroupRole;
  operation: SystemAdminRoleOperation;
  sourceGroup?: MembershipDialogGroup;
  sourceUser?: { id: string; displayName: string; email: string | null };
  subject: string;
  targetGroup?: MembershipDialogGroup;
};

/** メンバー除去の対象グループを表示する。 */
function RemoveMembershipDescription({
  operation,
  sourceGroup,
}: MembershipOperationDescriptionProps) {
  if (operation !== "remove" || !sourceGroup) return null;
  return `対象グループ: ${sourceGroup.name}（${sourceGroup.id}）`;
}

/** メンバー追加の追加先グループを表示する。 */
function AddMembershipDescription({ operation, targetGroup }: MembershipOperationDescriptionProps) {
  if (operation !== "add" || !targetGroup) return null;
  return `追加先: ${targetGroup.name}（${targetGroup.id}）`;
}

/** メンバー移動の移動元グループを表示する。 */
function TransferSourceDescription({
  operation,
  sourceGroup,
}: MembershipOperationDescriptionProps) {
  if (operation !== "transfer" || !sourceGroup) return null;
  return `移動元: ${sourceGroup.name}（${sourceGroup.id}）`;
}

/** メンバー移動の移動先グループを表示する。 */
function TransferTargetDescription({
  operation,
  targetGroup,
}: MembershipOperationDescriptionProps) {
  if (operation !== "transfer" || !targetGroup) return null;
  return ` 移動先: ${targetGroup.name}（${targetGroup.id}）`;
}

/** active group変更の対象グループを表示する。 */
function SetActiveGroupDescription({
  operation,
  targetGroup,
}: MembershipOperationDescriptionProps) {
  if (operation !== "set_active" || !targetGroup) return null;
  return `対象: ${targetGroup.name}（${targetGroup.id}）`;
}

/** role変更の対象グループと変更前後roleを表示する。 */
function RoleChangeDescription({
  currentRole,
  newRole,
  operation,
  sourceGroup,
}: MembershipOperationDescriptionProps) {
  if (operation !== "role_change") return null;
  return `対象グループ: ${sourceGroup?.name ?? "-"}（${sourceGroup?.id ?? "-"}） / role: ${currentRole ? displayLabel(groupRoleLabels, currentRole) : "-"} → ${newRole ? displayLabel(groupRoleLabels, newRole) : "-"}`;
}

/** owner付替えの付替え元と付替え先を表示する。 */
function OwnerTransferDescription({
  operation,
  sourceUser,
  subject,
}: MembershipOperationDescriptionProps) {
  if (operation !== "owner_transfer" || !sourceUser) return null;
  return `付替え元: ${sourceUser.displayName}（${sourceUser.id}） → 付替え先: ${subject}`;
}

/** 操作対象とグループ関係の説明を表示する。 */
export function MembershipChangeDescription({
  actionLabel,
  currentRole,
  newRole,
  operation,
  sourceGroup,
  sourceUser,
  subject,
  target,
  targetGroup,
}: {
  actionLabel: string;
  currentRole?: GroupRole;
  newRole?: GroupRole;
  operation: SystemAdminRoleOperation;
  sourceGroup?: MembershipDialogGroup;
  sourceUser?: { id: string; displayName: string; email: string | null };
  subject: string;
  target: TargetUser;
  targetGroup?: MembershipDialogGroup;
}) {
  const operationProps = {
    currentRole,
    newRole,
    operation,
    sourceGroup,
    sourceUser,
    subject,
    targetGroup,
  };
  return (
    <Typography id="system-admin-membership-dialog-description" variant="body2">
      {subject}（user document: {target?.id ?? "不明"}）に対して「{actionLabel}
      」を実行します。
      <br />
      <RemoveMembershipDescription {...operationProps} />
      <AddMembershipDescription {...operationProps} />
      <TransferSourceDescription {...operationProps} />
      <TransferTargetDescription {...operationProps} />
      <SetActiveGroupDescription {...operationProps} />
      <RoleChangeDescription {...operationProps} />
      <OwnerTransferDescription {...operationProps} />
      <br />
      所属だけを変更し、家計データは移動しません。
    </Typography>
  );
}

/** 操作理由の入力・文字数・エラーを表示する。 */
export function MembershipReasonSection({
  confirming,
  descriptionId,
  error,
  helperId,
  reasonState,
}: {
  confirming: boolean;
  descriptionId: string;
  error?: string;
  helperId: string;
  reasonState: ReasonState;
}) {
  return (
    <>
      <TextField
        autoFocus
        disabled={confirming}
        error={Boolean(reasonState.reasonError)}
        fullWidth
        helperText={reasonState.reasonError || "監査目的の理由を入力してください"}
        slotProps={{
          formHelperText: { id: helperId },
          htmlInput: { "aria-describedby": `${descriptionId} ${helperId}` },
        }}
        label="操作理由"
        onChange={(event) => reasonState.setReason(event.target.value)}
        value={reasonState.reason}
      />
      <Typography aria-live="polite" sx={{ color: "text.secondary" }} variant="caption">
        {reasonState.normalizedReason.length}/{MAX_REASON_LENGTH}文字
      </Typography>
      {error ? (
        <Typography color="error" role="alert" variant="body2">
          {error}
        </Typography>
      ) : null}
    </>
  );
}

/** 所属操作の実行・取消操作を表示する。 */
export function MembershipChangeActions({
  confirming,
  onCancel,
  onConfirm,
  operation,
  reasonState,
  target,
}: {
  confirming: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
  operation: SystemAdminRoleOperation;
  reasonState: ReasonState;
  target: TargetUser;
}) {
  return (
    <DialogActions>
      <Button disabled={confirming} onClick={onCancel}>
        戻る
      </Button>
      <Button
        color={operation === "remove" ? "error" : "primary"}
        disabled={confirming || Boolean(reasonState.reasonError) || !target}
        onClick={() => {
          if (reasonState.reasonResult.success) onConfirm(reasonState.reasonResult.reason);
        }}
        startIcon={confirming ? <CircularProgress color="inherit" size={16} /> : undefined}
        variant="contained"
      >
        実行する
      </Button>
    </DialogActions>
  );
}

/** 環境注意と操作内容・理由入力を表示する。 */
export function MembershipChangeDialogContent({
  actionLabel,
  confirming,
  currentRole,
  descriptionId,
  environment,
  error,
  helperId,
  newRole,
  operation,
  reasonState,
  sourceGroup,
  sourceUser,
  subject,
  target,
  targetGroup,
}: {
  actionLabel: string;
  confirming: boolean;
  currentRole?: GroupRole;
  descriptionId: string;
  environment: string;
  error?: string;
  helperId: string;
  newRole?: GroupRole;
  operation: SystemAdminRoleOperation;
  reasonState: ReasonState;
  sourceGroup?: MembershipDialogGroup;
  sourceUser?: { id: string; displayName: string; email: string | null };
  subject: string;
  target: TargetUser;
  targetGroup?: MembershipDialogGroup;
}) {
  return (
    <DialogContent>
      <Stack spacing={2}>
        <SystemAdminEnvironmentNotice environment={environment} />
        <MembershipChangeDescription
          actionLabel={actionLabel}
          currentRole={currentRole}
          newRole={newRole}
          operation={operation}
          sourceGroup={sourceGroup}
          sourceUser={sourceUser}
          subject={subject}
          target={target}
          targetGroup={targetGroup}
        />
        <MembershipReasonSection
          confirming={confirming}
          descriptionId={descriptionId}
          error={error}
          helperId={helperId}
          reasonState={reasonState}
        />
      </Stack>
    </DialogContent>
  );
}
