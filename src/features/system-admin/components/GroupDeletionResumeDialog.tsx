import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  MAX_REASON_LENGTH,
  normalizeSystemAdminReason,
} from "../../../../lib/domain/systemAdmin/reason";
import { SystemAdminEnvironmentNotice } from "./SystemAdminEnvironmentNotice";
import { useSystemAdminActionReason } from "./useSystemAdminActionReason";

type GroupDeletionResumeDialogProps = {
  open: boolean;
  targetGroupNameSnapshot: string | undefined;
  environment: string;
  saving: boolean;
  error: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
};

export function GroupDeletionResumeDialog({
  open,
  targetGroupNameSnapshot,
  environment,
  saving,
  error,
  onClose,
  onConfirm,
}: GroupDeletionResumeDialogProps) {
  const { normalizedReason, reason, reasonError, setReason } = useSystemAdminActionReason({
    open,
    suppressEmptyError: true,
    targetKey: targetGroupNameSnapshot ?? null,
  });
  return (
    <Dialog fullWidth maxWidth="sm" onClose={onClose} open={open}>
      <DialogTitle>削除処理を再開</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <SystemAdminEnvironmentNotice environment={environment} />
          <Typography>対象: {targetGroupNameSnapshot ?? "-"}</Typography>
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            失敗したstageから再開します。削除開始・取消・復元は行いません。
          </Typography>
          <TextField
            autoFocus
            error={Boolean(reasonError)}
            helperText={
              reasonError || `${normalizedReason.length}/${MAX_REASON_LENGTH}文字（必須）`
            }
            label="再開理由"
            minRows={3}
            multiline
            name="group-deletion-resume-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          {error ? (
            <Alert aria-live="polite" severity="error">
              {error}
            </Alert>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={saving} onClick={onClose}>
          キャンセル
        </Button>
        <Button
          disabled={saving || !normalizeSystemAdminReason(normalizedReason).success}
          onClick={() => void onConfirm(normalizedReason)}
          variant="contained"
        >
          再開する
        </Button>
      </DialogActions>
    </Dialog>
  );
}
