import {
  Alert,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  NOTIFICATION_CHANNEL_LABELS,
  NOTIFICATION_TYPE_LABELS,
} from "../../../../../lib/domain/notifications/model";
import { SystemAdminEnvironmentNotice } from "../SystemAdminEnvironmentNotice";
import type { useNotificationSettingChange } from "./useNotificationSettingChange";

type ChangeState = ReturnType<typeof useNotificationSettingChange>;

/** 通知OFFの影響を種別に応じて説明する。 */
function NotificationDisableNotice({
  enabled,
  mandatory,
}: {
  enabled: boolean;
  mandatory: boolean;
}) {
  if (enabled) return null;
  return (
    <Alert severity={mandatory ? "warning" : "info"} variant="outlined">
      {mandatory
        ? "このメールは必須通知です。OFFにするとユーザーに送信されなくなります。"
        : "OFFにすると対象ユーザーへこの通知が届かなくなります。"}
    </Alert>
  );
}

/** 監査理由の入力欄と文字数を表示する。 */
function NotificationReasonFields({
  maxReasonLength,
  normalizedReason,
  reason,
  reasonFieldError,
  saving,
  setReason,
}: Pick<
  ChangeState,
  "maxReasonLength" | "normalizedReason" | "reason" | "reasonFieldError" | "saving" | "setReason"
>) {
  return (
    <>
      <TextField
        autoFocus
        disabled={saving}
        error={Boolean(reasonFieldError)}
        fullWidth
        helperText={reasonFieldError || "監査目的の理由を入力してください"}
        label="変更理由（必須）"
        multiline
        onChange={(event) => setReason(event.target.value)}
        required
        value={reason}
      />
      <Typography
        aria-live="polite"
        color={normalizedReason.length > maxReasonLength ? "error" : "text.secondary"}
        variant="caption"
      >
        {normalizedReason.length}/{maxReasonLength}文字
      </Typography>
    </>
  );
}

/** 必須通知停止の確認checkboxを表示する。 */
function MandatoryDisableConfirmation({
  confirmed,
  saving,
  setConfirmed,
}: Pick<ChangeState, "confirmed" | "saving" | "setConfirmed">) {
  return (
    <FormControlLabel
      control={
        <Checkbox
          checked={confirmed}
          disabled={saving}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
      }
      label="必須メールを停止することを確認しました"
    />
  );
}

/** 変更対象と理由入力をdialog本文へ表示する。 */
function NotificationSettingChangeContent({
  environment,
  state,
}: {
  environment: string;
  state: ChangeState;
}) {
  const { pending } = state;
  if (!pending) return null;
  return (
    <Stack spacing={2} sx={{ mt: 1 }}>
      <SystemAdminEnvironmentNotice environment={environment} />
      <Typography>
        {NOTIFICATION_TYPE_LABELS[pending.type]}（{NOTIFICATION_CHANNEL_LABELS[pending.channel]}
        ）を{pending.enabled ? "ON" : "OFF"}にします。
      </Typography>
      <NotificationDisableNotice enabled={pending.enabled} mandatory={pending.mandatory} />
      {state.dialogError ? (
        <Alert severity="error" variant="outlined">
          {state.dialogError}
        </Alert>
      ) : null}
      <NotificationReasonFields
        maxReasonLength={state.maxReasonLength}
        normalizedReason={state.normalizedReason}
        reason={state.reason}
        reasonFieldError={state.reasonFieldError}
        saving={state.saving}
        setReason={state.setReason}
      />
      {state.mandatoryDisable ? (
        <MandatoryDisableConfirmation
          confirmed={state.confirmed}
          saving={state.saving}
          setConfirmed={state.setConfirmed}
        />
      ) : null}
    </Stack>
  );
}

/** 通知設定変更dialogの保存・キャンセル操作を表示する。 */
function NotificationSettingChangeActions({ state }: { state: ChangeState }) {
  return (
    <DialogActions>
      <Button disabled={state.saving} onClick={state.closeDialog}>
        キャンセル
      </Button>
      <Button
        disabled={state.saving || !state.canSave}
        onClick={() => void state.handleSave()}
        variant="contained"
      >
        {state.saving ? <CircularProgress size={18} /> : "保存"}
      </Button>
    </DialogActions>
  );
}

/** 通知設定変更の理由入力と確認ダイアログを表示する。 */
export function NotificationSettingChangeDialog({
  state,
  environment,
}: {
  state: ChangeState;
  environment: string;
}) {
  return (
    <Dialog
      fullWidth
      maxWidth="sm"
      onClose={() => {
        if (!state.saving) state.closeDialog();
      }}
      open={state.pending !== null}
    >
      <DialogTitle>通知設定の変更</DialogTitle>
      <DialogContent>
        <NotificationSettingChangeContent environment={environment} state={state} />
      </DialogContent>
      <NotificationSettingChangeActions state={state} />
    </Dialog>
  );
}
