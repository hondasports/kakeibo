import {
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { MAX_REASON_LENGTH } from "../../../../lib/domain/systemAdmin/reason";
import { formatDateTimeForDisplay } from "../../../utils/date";
import type { ServiceInvitationItem } from "../hooks/useSystemAdminInvitations";
import { SystemAdminEnvironmentNotice } from "./SystemAdminEnvironmentNotice";
import { useSystemAdminActionReason } from "./useSystemAdminActionReason";

type Props = {
  kind: "revoke" | "resend" | null;
  invitation: ServiceInvitationItem | null;
  environment: string;
  confirming: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
};

const copy = {
  revoke: {
    title: "招待を取り消す",
    notice: "招待を取り消すと、招待メールのリンクは使えなくなります。",
    action: "取り消す",
    color: "error" as const,
  },
  resend: {
    title: "招待メールを再送する",
    notice:
      "同じ招待のメールを、もう一度送ります。招待のリンクが変わる場合があり、その場合は以前に送ったメールのリンクは使えなくなります。",
    action: "再送する",
    color: "primary" as const,
  },
};

/** 取り消し・再送の確認と理由入力。監査ログに理由が残る。 */
export function SystemAdminInvitationOperationDialog({
  kind,
  invitation,
  environment,
  confirming,
  error,
  onCancel,
  onConfirm,
}: Props) {
  const open = kind !== null && invitation !== null;
  const { normalizedReason, reason, reasonError, setReason } = useSystemAdminActionReason({
    open,
    targetKey: invitation ? `${kind}:${invitation.id}` : null,
  });
  const text = copy[kind ?? "revoke"];

  return (
    <Dialog fullWidth maxWidth="sm" onClose={confirming ? undefined : onCancel} open={open}>
      <DialogTitle>{text.title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <SystemAdminEnvironmentNotice environment={environment} />
          <Typography>
            招待先: {invitation?.email ?? "不明"}
            <br />
            作成日時: {invitation ? formatDateTimeForDisplay(invitation.createdAt) : "不明"}
          </Typography>
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            {text.notice}ユーザー、所属、家計データは変更しません。
          </Typography>
          <TextField
            autoFocus
            disabled={confirming}
            error={Boolean(reasonError)}
            fullWidth
            helperText={reasonError || "監査目的の理由を入力してください"}
            label="操作理由"
            onChange={(event) => setReason(event.target.value)}
            value={reason}
          />
          <Typography aria-live="polite" sx={{ color: "text.secondary" }} variant="caption">
            {normalizedReason.length}/{MAX_REASON_LENGTH}文字
          </Typography>
          {error ? (
            <Typography color="error" role="alert" variant="body2">
              {error}
            </Typography>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={confirming} onClick={onCancel}>
          戻る
        </Button>
        <Button
          color={text.color}
          disabled={confirming || Boolean(reasonError) || !open}
          onClick={() => onConfirm(normalizedReason)}
          startIcon={confirming ? <CircularProgress color="inherit" size={16} /> : undefined}
          variant="contained"
        >
          {text.action}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
