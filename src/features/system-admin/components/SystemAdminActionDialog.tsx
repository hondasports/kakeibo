import { Dialog, DialogTitle } from "@mui/material";
import type { SystemAdminListItem, UserSearchItem } from "../types";
import {
  SystemAdminActionDialogActions,
  SystemAdminActionDialogContent,
} from "./SystemAdminActionDialogSections";
import { useSystemAdminActionReason } from "./useSystemAdminActionReason";

export type SystemAdminAction = "grant" | "regrant" | "revoke";

type SystemAdminActionDialogProps = {
  open: boolean;
  action: SystemAdminAction;
  target: SystemAdminListItem | UserSearchItem | null;
  environment: string;
  confirming: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
};

const actionLabel: Record<SystemAdminAction, string> = {
  grant: "付与",
  regrant: "再付与",
  revoke: "剥奪",
};

export function SystemAdminActionDialog({
  open,
  action,
  target,
  environment,
  confirming,
  error,
  onCancel,
  onConfirm,
}: SystemAdminActionDialogProps) {
  const targetKey = target ? ("targetUserId" in target ? target.targetUserId : target.id) : null;
  const { normalizedReason, reason, reasonError, setReason } = useSystemAdminActionReason({
    open,
    targetKey,
  });
  const titleId = "system-admin-action-dialog-title";
  const descriptionId = "system-admin-action-dialog-description";
  const helperTextId = "system-admin-reason-helper";
  const label = actionLabel[action];

  return (
    <Dialog
      aria-describedby={descriptionId}
      aria-labelledby={titleId}
      fullWidth
      maxWidth="sm"
      onClose={confirming ? undefined : onCancel}
      open={open}
    >
      <DialogTitle id={titleId}>{label}を確認</DialogTitle>
      <SystemAdminActionDialogContent
        action={action}
        confirming={confirming}
        descriptionId={descriptionId}
        environment={environment}
        error={error}
        helperTextId={helperTextId}
        label={label}
        normalizedReason={normalizedReason}
        reason={reason}
        reasonError={reasonError}
        setReason={setReason}
        target={target}
      />
      <SystemAdminActionDialogActions
        action={action}
        confirming={confirming}
        disabled={confirming || Boolean(reasonError) || !target}
        label={label}
        normalizedReason={normalizedReason}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    </Dialog>
  );
}
