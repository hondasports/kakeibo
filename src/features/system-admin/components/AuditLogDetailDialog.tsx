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

/**
 * 対象の表示名に添えるIDを表示する。メールアドレスを伏せた後も、元の記録をたどれるようにする。
 * 人が対象の操作では targetId にグループが入ることがあるため、本人のIDを優先する。
 */
function AuditLogTargetIdRow({ selected }: { selected: SystemAdminAuditItem }) {
  const id = selected.targetUserId ?? selected.targetId;
  if (!selected.targetDisplayName || !id) return null;
  return (
    <Typography sx={{ overflowWrap: "anywhere" }}>
      {selected.targetUserId ? "対象ユーザーのID" : "対象のID"}: {id}
    </Typography>
  );
}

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
            <AuditLogTargetIdRow selected={selected} />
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
