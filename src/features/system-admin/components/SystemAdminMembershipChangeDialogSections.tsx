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
import type { useMembershipChangeReason } from "./useMembershipChangeReason";

type TargetUser = {
  id: string;
  displayName: string;
  email: string | null;
  activeGroupId: string | null;
} | null;

type ReasonState = ReturnType<typeof useMembershipChangeReason>;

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
  return (
    <Typography id="system-admin-membership-dialog-description" variant="body2">
      {subject}（user document: {target?.id ?? "不明"}）に対して「{actionLabel}
      」を実行します。
      <br />
      {operation === "remove" && sourceGroup
        ? `対象グループ: ${sourceGroup.name}（${sourceGroup.id}）`
        : null}
      {operation === "add" && targetGroup
        ? `追加先: ${targetGroup.name}（${targetGroup.id}）`
        : null}
      {operation === "transfer" && sourceGroup
        ? `移動元: ${sourceGroup.name}（${sourceGroup.id}）`
        : null}
      {operation === "transfer" && targetGroup
        ? ` 移動先: ${targetGroup.name}（${targetGroup.id}）`
        : null}
      {operation === "set_active" && targetGroup
        ? `対象: ${targetGroup.name}（${targetGroup.id}）`
        : null}
      {operation === "role_change"
        ? `対象グループ: ${sourceGroup?.name ?? "-"}（${sourceGroup?.id ?? "-"}） / role: ${currentRole ? displayLabel(groupRoleLabels, currentRole) : "-"} → ${newRole ? displayLabel(groupRoleLabels, newRole) : "-"}`
        : null}
      {operation === "owner_transfer" && sourceUser
        ? `付替え元: ${sourceUser.displayName}（${sourceUser.id}） → 付替え先: ${subject}`
        : null}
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
      <Typography aria-live="polite" color="text.secondary" variant="caption">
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
