import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Box, Stack, Typography } from "@mui/material";
import {
  EmailNotificationSetting,
  LineNotificationSetting,
  MandatoryEmailNotificationList,
  NotificationSavedSnackbar,
  NotificationSettingsLoading,
} from "./NotificationSettingsSections";
import { SettingsSectionErrorBoundary } from "./SettingsSectionErrorBoundary";
import type { NotificationChannel } from "../../../../lib/domain/notifications/model";

type Channel = NotificationChannel;

export function NotificationSettingsPanel() {
  return (
    <Box id="notifications">
      <Typography component="h2" variant="h5">
        通知設定
      </Typography>
      <Typography sx={{ color: "text.secondary", mt: 0.75 }} variant="body2">
        AIレビューの通知をどこで受け取るか設定できます。変更は切り替えた時点ですぐに保存されます。
      </Typography>
      <SettingsSectionErrorBoundary>
        <NotificationSettingsContent />
      </SettingsSectionErrorBoundary>
    </Box>
  );
}

function NotificationSettingsContent() {
  const settings = useQuery(api.notifications.queries.getMyNotificationSettings);
  const updatePreference = useMutation(api.notifications.mutations.updateMyNotificationPreference);
  const [savingChannel, setSavingChannel] = useState<Channel | null>(null);
  const [errorFeedback, setErrorFeedback] = useState<{ channel: Channel; message: string } | null>(
    null,
  );
  const [snackbar, setSnackbar] = useState("");

  const handleToggle = async (channel: Channel, enabled: boolean) => {
    setSavingChannel(channel);
    setErrorFeedback(null);
    try {
      await updatePreference({ type: "ai_review_required", channel, enabled });
      setSnackbar("通知設定を保存しました");
    } catch {
      setErrorFeedback({
        channel,
        message: "通知設定を保存できませんでした。もう一度お試しください",
      });
    } finally {
      setSavingChannel(null);
    }
  };

  if (settings === undefined) return <NotificationSettingsLoading />;

  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <EmailNotificationSetting
        errorFeedback={errorFeedback}
        savingChannel={savingChannel}
        settings={settings}
        onToggle={handleToggle}
      />
      <LineNotificationSetting
        errorFeedback={errorFeedback}
        savingChannel={savingChannel}
        settings={settings}
        onToggle={handleToggle}
      />
      <MandatoryEmailNotificationList />
      <NotificationSavedSnackbar message={snackbar} onClose={() => setSnackbar("")} />
    </Stack>
  );
}
