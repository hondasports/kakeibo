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

/** 通知設定変更の理由入力と確認ダイアログを表示する。 */
export function NotificationSettingChangeDialog({
  state,
  environment,
}: {
  state: ChangeState;
  environment: string;
}) {
  const {
    pending,
    reason,
    confirmed,
    saving,
    dialogError,
    mandatoryDisable,
    normalizedReason,
    reasonFieldError,
    canSave,
    maxReasonLength,
    setReason,
    setConfirmed,
    closeDialog,
    handleSave,
  } = state;
  return (
    <Dialog
      fullWidth
      maxWidth="sm"
      onClose={() => {
        if (!saving) closeDialog();
      }}
      open={pending !== null}
    >
      <DialogTitle>通知設定の変更</DialogTitle>
      <DialogContent>
        {pending ? (
          <Stack spacing={2} sx={{ mt: 1 }}>
            <SystemAdminEnvironmentNotice environment={environment} />
            <Typography>
              {NOTIFICATION_TYPE_LABELS[pending.type]}（
              {NOTIFICATION_CHANNEL_LABELS[pending.channel]}
              ）を{pending.enabled ? "ON" : "OFF"}にします。
            </Typography>
            {pending.enabled ? null : (
              <Alert severity={pending.mandatory ? "warning" : "info"} variant="outlined">
                {pending.mandatory
                  ? "このメールは必須通知です。OFFにするとユーザーに送信されなくなります。"
                  : "OFFにすると対象ユーザーへこの通知が届かなくなります。"}
              </Alert>
            )}
            {dialogError ? (
              <Alert severity="error" variant="outlined">
                {dialogError}
              </Alert>
            ) : null}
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
            {mandatoryDisable ? (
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
            ) : null}
          </Stack>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button disabled={saving} onClick={closeDialog}>
          キャンセル
        </Button>
        <Button disabled={saving || !canSave} onClick={() => void handleSave()} variant="contained">
          {saving ? <CircularProgress size={18} /> : "保存"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
