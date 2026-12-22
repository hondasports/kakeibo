import { Alert, Box, Button, CircularProgress, Stack, TextField, Typography } from "@mui/material";
import {
  getNormalizeReasonErrorMessage,
  normalizeSystemAdminReason,
} from "../../../../lib/domain/systemAdmin/reason";
import { SERVICE_INVITATION_EXPIRES_IN_DAYS } from "../../../../lib/domain/systemAdmin/serviceInvitation";
import { SystemAdminSection } from "../pages/SystemAdminPageFrame";

type Props = {
  email: string;
  reason: string;
  sending: boolean;
  error: string;
  onEmailChange: (value: string) => void;
  onReasonChange: (value: string) => void;
  onSubmit: () => void;
};

/** メールアドレスと理由を入れて、システムへの招待を送るフォーム。 */
export function SystemAdminInvitationSendForm({
  email,
  reason,
  sending,
  error,
  onEmailChange,
  onReasonChange,
  onSubmit,
}: Props) {
  const reasonResult = normalizeSystemAdminReason(reason);
  const reasonError =
    reason && !reasonResult.success ? getNormalizeReasonErrorMessage(reasonResult.error) : "";
  const canSubmit = !sending && email.trim() !== "" && reasonResult.success;

  return (
    <SystemAdminSection title="システムに招待する">
      <Box
        component="form"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) onSubmit();
        }}
      >
        <Stack spacing={2}>
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            Suzumemoの招待メールを送ります。招待の有効期限は{SERVICE_INVITATION_EXPIRES_IN_DAYS}
            日間です。招待された人はGoogleアカウントで登録します。
          </Typography>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
            <TextField
              autoComplete="off"
              disabled={sending}
              fullWidth
              label="招待するメールアドレス"
              onChange={(event) => onEmailChange(event.target.value)}
              type="email"
              value={email}
            />
            <TextField
              disabled={sending}
              error={Boolean(reasonError)}
              fullWidth
              helperText={reasonError || "監査ログに残す理由を入力してください"}
              label="招待の理由"
              onChange={(event) => onReasonChange(event.target.value)}
              value={reason}
            />
          </Stack>
          {error ? (
            <Alert role="alert" severity="error" variant="outlined">
              {error}
            </Alert>
          ) : null}
          <Stack direction="row">
            <Button
              disabled={!canSubmit}
              startIcon={sending ? <CircularProgress color="inherit" size={16} /> : undefined}
              type="submit"
              variant="contained"
            >
              招待を送る
            </Button>
          </Stack>
        </Stack>
      </Box>
    </SystemAdminSection>
  );
}
