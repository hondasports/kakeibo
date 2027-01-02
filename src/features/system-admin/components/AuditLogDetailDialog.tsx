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
 * 人が対象の操作で targetId が本人と違うときは、操作したグループを指す。
 */
function AuditLogTargetIdRows({ selected }: { selected: SystemAdminAuditItem }) {
  const { targetDisplayName, targetId, targetUserId } = selected;
  const rows = targetUserId
    ? [
        { label: "対象ユーザーのID", id: targetDisplayName ? targetUserId : undefined },
        { label: "対象グループのID", id: targetId === targetUserId ? undefined : targetId },
      ]
    : [{ label: "対象のID", id: targetDisplayName ? targetId : undefined }];
  return rows.map(({ label, id }) =>
    id ? (
      <Typography key={label} sx={{ overflowWrap: "anywhere" }}>
        {label}: {id}
      </Typography>
    ) : null,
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
            <AuditLogTargetIdRows selected={selected} />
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
