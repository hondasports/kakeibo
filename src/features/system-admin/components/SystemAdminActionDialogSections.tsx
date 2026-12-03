import {
  Alert,
  Button,
  CircularProgress,
  DialogActions,
  DialogContent,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { MAX_REASON_LENGTH } from "../../../../lib/domain/systemAdmin/reason";
import type { SystemAdminListItem, UserSearchItem } from "../types";
import type { SystemAdminAction } from "./SystemAdminActionDialog";
import { SystemAdminEnvironmentNotice } from "./SystemAdminEnvironmentNotice";

/** 実行後状態の説明文を返す。 */
function getResultStateText(action: SystemAdminAction) {
  if (action === "revoke") return "有効 → 剥奪済み";
  if (action === "regrant") return "剥奪済み → 有効";
  return "未登録または無効 → 有効";
}

/** 操作対象・環境警告・理由入力を表示する。 */
export function SystemAdminActionDialogContent({
  action,
  confirming,
  descriptionId,
  environment,
  error,
  helperTextId,
  label,
  normalizedReason,
  reason,
  reasonError,
  setReason,
  target,
}: {
  action: SystemAdminAction;
  confirming: boolean;
  descriptionId: string;
  environment: string;
  error?: string;
  helperTextId: string;
  label: string;
  normalizedReason: string;
  reason: string;
  reasonError: string;
  setReason: (reason: string) => void;
  target: SystemAdminListItem | UserSearchItem | null;
}) {
  return (
    <DialogContent>
      <Stack spacing={2}>
        <SystemAdminEnvironmentNotice environment={environment} />
        <Typography id={descriptionId} variant="body2">
          {target?.displayName ?? "対象ユーザー"}（
          {target ? ("targetUserId" in target ? target.targetUserId : target.userId) : "不明"}
          ）に対して「{label}」を実行します。この操作は監査ログに記録されます。
        </Typography>
        <Typography variant="body2">実行後の状態: {getResultStateText(action)}</Typography>
        {action === "revoke" ? (
          <Alert severity="warning" variant="outlined">
            剥奪した管理者を復旧するには、別の有効な管理者の操作が必要です。
          </Alert>
        ) : null}
        <TextField
          autoFocus
          disabled={confirming}
          error={Boolean(reasonError)}
          fullWidth
          helperText={reasonError || "監査目的の理由を入力してください"}
          slotProps={{
            formHelperText: { id: helperTextId },
            htmlInput: {
              "aria-describedby": `${descriptionId} ${helperTextId} system-admin-reason-count`,
            },
          }}
          label="操作理由"
          onChange={(event) => setReason(event.target.value)}
          value={reason}
        />
        <Typography
          aria-live="polite"
          color={normalizedReason.length > MAX_REASON_LENGTH ? "error" : "text.secondary"}
          id="system-admin-reason-count"
          variant="caption"
        >
          {normalizedReason.length}/{MAX_REASON_LENGTH}文字
        </Typography>
        {error ? (
          <Typography color="error" role="alert" variant="body2">
            {error}
          </Typography>
        ) : null}
      </Stack>
    </DialogContent>
  );
}

/** 操作のキャンセルと確定ボタンを表示する。 */
export function SystemAdminActionDialogActions({
  action,
  confirming,
  disabled,
  label,
  normalizedReason,
  onCancel,
  onConfirm,
}: {
  action: SystemAdminAction;
  confirming: boolean;
  disabled: boolean;
  label: string;
  normalizedReason: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  return (
    <DialogActions>
      <Button disabled={confirming} onClick={onCancel}>
        戻る
      </Button>
      <Button
        color={action === "revoke" ? "error" : "primary"}
        disabled={disabled}
        onClick={() => onConfirm(normalizedReason)}
        startIcon={confirming ? <CircularProgress color="inherit" size={16} /> : undefined}
        variant="contained"
      >
        {label}する
      </Button>
    </DialogActions>
  );
}
