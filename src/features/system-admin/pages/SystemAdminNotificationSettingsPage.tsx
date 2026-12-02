import { api } from "../../../../convex/_generated/api";
import { useQuery } from "convex/react";
import { Alert, Skeleton, Stack } from "@mui/material";
import { SystemAdminPageFrame } from "./SystemAdminPageFrame";
import { NotificationSettingChangeDialog } from "../components/notification-settings/NotificationSettingChangeDialog";
import { NotificationSettingsTable } from "../components/notification-settings/NotificationSettingsTable";
import { useNotificationSettingChange } from "../components/notification-settings/useNotificationSettingChange";

/** 通知設定の一覧表示と変更ダイアログを組み立てる。 */
export function SystemAdminNotificationSettingsPage() {
  const settings = useQuery(api.notificationSettings.getNotificationSettings);
  const context = useQuery(api.systemAdmins.getMySystemAdminContext);
  const change = useNotificationSettingChange({ contextReady: context !== undefined });

  return (
    <SystemAdminPageFrame
      description="通知種別・チャネルごとの全体設定を変更します。変更は監査ログに記録されます。"
      title="通知設定"
    >
      {change.feedback ? (
        <Alert severity={change.feedback.severity} variant="outlined">
          {change.feedback.message}
        </Alert>
      ) : null}
      {settings === undefined ? (
        <Stack spacing={1}>
          <Skeleton height={40} variant="rounded" />
          <Skeleton height={40} variant="rounded" />
          <Skeleton height={40} variant="rounded" />
        </Stack>
      ) : (
        <NotificationSettingsTable
          items={settings.items}
          saving={change.saving}
          onOpenChange={change.openDialog}
        />
      )}
      <NotificationSettingChangeDialog
        state={change}
        environment={context?.environment ?? "確認中"}
      />
    </SystemAdminPageFrame>
  );
}
