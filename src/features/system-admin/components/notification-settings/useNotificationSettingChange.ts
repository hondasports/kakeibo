import { api } from "../../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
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

/** 通知設定変更ダイアログの入力・検証・保存を管理する。 */
export function useNotificationSettingChange({ contextReady }: { contextReady: boolean }) {
  const updateSetting = useMutation(api.notificationSettings.updateNotificationSetting);
  const [pending, setPending] = useState<PendingNotificationSettingChange | null>(null);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    severity: "success" | "error";
    message: string;
  } | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const openDialog = (change: PendingNotificationSettingChange) => {
    setPending(change);
    setReason("");
    setConfirmed(false);
    setFeedback(null);
    setDialogError(null);
  };

  const handleSave = async () => {
    if (!pending) return;
    const reasonResult = normalizeSystemAdminReason(reason);
    if (!reasonResult.success) {
      setDialogError(getNormalizeReasonErrorMessage(reasonResult.error));
      return;
    }
    setSaving(true);
    setDialogError(null);
    try {
      await updateSetting({
        type: pending.type,
        channel: pending.channel,
        enabled: pending.enabled,
        reason: reasonResult.reason,
        ...(pending.mandatory && !pending.enabled ? { confirmMandatoryEmailDisable: true } : {}),
      });
      setFeedback({ severity: "success", message: "通知設定を更新しました" });
      setPending(null);
    } catch {
      setDialogError("通知設定を更新できませんでした。入力内容を確認して再試行してください");
    } finally {
      setSaving(false);
    }
  };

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

  return {
    pending,
    reason,
    confirmed,
    saving,
    feedback,
    dialogError,
    mandatoryDisable,
    normalizedReason,
    reasonFieldError,
    canSave,
    maxReasonLength: MAX_REASON_LENGTH,
    setReason,
    setConfirmed,
    closeDialog: () => setPending(null),
    openDialog,
    handleSave,
  };
}
