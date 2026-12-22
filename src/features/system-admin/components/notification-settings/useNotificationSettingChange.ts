import { api } from "../../../../../convex/_generated/api";
import type { SaveFeedbackSeverity } from "../../../ui/feedback";
import { useState } from "react";
import {
  getSystemAdminWriteErrorMessage,
  isSystemAdminReverificationHint,
  SYSTEM_ADMIN_REVERIFICATION_GUIDANCE,
  useSystemAdminReverifiedAction,
} from "../../hooks/useSystemAdminReverifiedAction";
import type { NotificationChannel } from "../../../../../lib/domain/notifications/model";
import {
  getNormalizeReasonErrorMessage,
  MAX_REASON_LENGTH,
  normalizeSystemAdminReason,
} from "../../../../../lib/domain/systemAdmin/reason";
import type { TransactionalEmailType } from "../../../../../lib/email/model";

export type PendingNotificationSettingChange = {
  type: TransactionalEmailType;
  channel: NotificationChannel;
  mandatory: boolean;
  enabled: boolean;
};

type NotificationSettingMutation = (args: {
  type: TransactionalEmailType;
  channel: NotificationChannel;
  enabled: boolean;
  reason: string;
  confirmMandatoryEmailDisable?: boolean;
}) => Promise<unknown>;

/** 変更対象・理由入力・確認・保存結果の状態を保持する。 */
function useNotificationSettingChangeState() {
  const [pending, setPending] = useState<PendingNotificationSettingChange | null>(null);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    severity: SaveFeedbackSeverity;
    message: string;
  } | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  return {
    confirmed,
    dialogError,
    feedback,
    pending,
    reason,
    saving,
    setConfirmed,
    setDialogError,
    setFeedback,
    setPending,
    setReason,
    setSaving,
  };
}

type NotificationSettingChangeState = ReturnType<typeof useNotificationSettingChangeState>;

/** 新しい変更対象に合わせてdialog入力を初期化して開く。 */
function createOpenNotificationSettingDialog({
  setConfirmed,
  setDialogError,
  setFeedback,
  setPending,
  setReason,
}: Pick<
  NotificationSettingChangeState,
  "setConfirmed" | "setDialogError" | "setFeedback" | "setPending" | "setReason"
>) {
  return (change: PendingNotificationSettingChange) => {
    setPending(change);
    setReason("");
    setConfirmed(false);
    setFeedback(null);
    setDialogError(null);
  };
}

/** 通知設定更新mutationの引数を組み立てる。 */
function buildUpdateNotificationSettingArgs({
  pending,
  reason,
}: {
  pending: PendingNotificationSettingChange;
  reason: string;
}) {
  return {
    type: pending.type,
    channel: pending.channel,
    enabled: pending.enabled,
    reason,
    ...(pending.mandatory && !pending.enabled ? { confirmMandatoryEmailDisable: true } : {}),
  };
}

/** 理由を検証して通知設定を保存し、結果をdialog/feedbackへ反映する。 */
function useSaveNotificationSetting({
  pending,
  reason,
  setDialogError,
  setFeedback,
  setPending,
  setSaving,
  updateSetting,
}: {
  pending: PendingNotificationSettingChange | null;
  reason: string;
  setDialogError: (error: string | null) => void;
  setFeedback: NotificationSettingChangeState["setFeedback"];
  setPending: (pending: PendingNotificationSettingChange | null) => void;
  setSaving: (saving: boolean) => void;
  updateSetting: NotificationSettingMutation;
}) {
  return async () => {
    if (!pending) return;
    const reasonResult = normalizeSystemAdminReason(reason);
    if (!reasonResult.success) {
      setDialogError(getNormalizeReasonErrorMessage(reasonResult.error));
      return;
    }
    setSaving(true);
    setDialogError(null);
    try {
      const result = await updateSetting(
        buildUpdateNotificationSettingArgs({ pending, reason: reasonResult.reason }),
      );
      if (isSystemAdminReverificationHint(result)) {
        setDialogError(SYSTEM_ADMIN_REVERIFICATION_GUIDANCE);
        return;
      }
      setFeedback({ severity: "success", message: "通知設定を更新しました" });
      setPending(null);
    } catch (error) {
      setDialogError(
        getSystemAdminWriteErrorMessage(
          error,
          "通知設定を更新できませんでした。入力内容を確認して再試行してください",
          { useCauseMessage: false },
        ),
      );
    } finally {
      setSaving(false);
    }
  };
}

/** 理由入力と必須通知確認から保存可否を導出する。 */
function deriveNotificationSettingFormState({
  confirmed,
  contextReady,
  pending,
  reason,
}: {
  confirmed: boolean;
  contextReady: boolean;
  pending: PendingNotificationSettingChange | null;
  reason: string;
}) {
  const mandatoryDisable = pending !== null && pending.mandatory && !pending.enabled;
  const normalizedReason = reason.trim();
  const reasonResult = normalizeSystemAdminReason(normalizedReason);
  const reasonFieldError =
    normalizedReason.length === 0
      ? ""
      : reasonResult.success
        ? ""
        : getNormalizeReasonErrorMessage(reasonResult.error);
  const canSave =
    contextReady &&
    normalizedReason.length > 0 &&
    reasonResult.success &&
    !(mandatoryDisable && !confirmed);
  return { canSave, mandatoryDisable, normalizedReason, reasonFieldError };
}

/** 通知設定変更ダイアログの入力・検証・保存を管理する。 */
export function useNotificationSettingChange({ contextReady }: { contextReady: boolean }) {
  const updateSetting = useSystemAdminReverifiedAction(
    api.systemAdminWriteActions.updateNotificationSetting,
  );
  const state = useNotificationSettingChangeState();
  const openDialog = createOpenNotificationSettingDialog(state);
  const handleSave = useSaveNotificationSetting({
    pending: state.pending,
    reason: state.reason,
    setDialogError: state.setDialogError,
    setFeedback: state.setFeedback,
    setPending: state.setPending,
    setSaving: state.setSaving,
    updateSetting,
  });
  const derived = deriveNotificationSettingFormState({
    confirmed: state.confirmed,
    contextReady,
    pending: state.pending,
    reason: state.reason,
  });

  return {
    pending: state.pending,
    reason: state.reason,
    confirmed: state.confirmed,
    saving: state.saving,
    feedback: state.feedback,
    dialogError: state.dialogError,
    ...derived,
    maxReasonLength: MAX_REASON_LENGTH,
    setReason: state.setReason,
    setConfirmed: state.setConfirmed,
    closeDialog: () => state.setPending(null),
    openDialog,
    handleSave,
  };
}
