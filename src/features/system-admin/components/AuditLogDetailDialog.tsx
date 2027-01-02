import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from "@mui/material";
import type { SystemAdminAuditItem } from "../types";
import { formatDateTimeWithSecondsInJapanTime } from "../../../utils/date";
import { auditResultLabels, displayLabel } from "../lib/displayLabels";
import { AuditLogConditionalDetailRows } from "./AuditLogDetailRows";

type AuditLogDetailDialogProps = {
  selected: SystemAdminAuditItem | null;
  formatAction: (action: SystemAdminAuditItem["action"]) => string;
  onClose: () => void;
};

export function AuditLogDetailDialog({
  selected,
  formatAction,
  onClose,
}: AuditLogDetailDialogProps) {
  return (
    <Dialog fullWidth maxWidth="sm" onClose={onClose} open={selected !== null}>
      <DialogTitle>監査ログ詳細</DialogTitle>
      <DialogContent>
        {selected ? (
          <Stack spacing={1}>
            <Typography>操作: {formatAction(selected.action)}</Typography>
            <Typography>結果: {displayLabel(auditResultLabels, selected.result)}</Typography>
            <Typography>
              日時: {formatDateTimeWithSecondsInJapanTime(selected.createdAt)}
            </Typography>
            <Typography sx={{ overflowWrap: "anywhere" }}>
              操作者: {selected.actorDisplayName ?? selected.actorUserId ?? selected.actorType}
            </Typography>
            <Typography sx={{ overflowWrap: "anywhere" }}>
              対象:{" "}
              {selected.targetDisplayName ?? selected.targetUserId ?? selected.targetId ?? "-"}
            </Typography>
            {selected.targetDisplayName && selected.targetId ? (
              <Typography sx={{ overflowWrap: "anywhere" }}>
                対象のID: {selected.targetId}
              </Typography>
            ) : null}
            <AuditLogConditionalDetailRows selected={selected} />
          </Stack>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>閉じる</Button>
      </DialogActions>
    </Dialog>
  );
}
