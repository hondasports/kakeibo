import {
  Alert,
  Box,
  CircularProgress,
  FormControlLabel,
  Skeleton,
  Snackbar,
  Stack,
  Switch,
  Typography,
} from "@mui/material";
import { isInvitationEmailType } from "../../../../lib/domain/email/model";
import {
  NOTIFICATION_CATALOG,
  type NotificationChannel,
} from "../../../../lib/domain/notifications/model";

type Channel = NotificationChannel;
type NotificationSettings = {
  emailEnabled: boolean;
  emailGloballyEnabled?: boolean;
  lineEnabled: boolean;
  lineGloballyEnabled?: boolean;
  lineLinked: boolean;
};

// 招待メールは登録前の人へ送るため、登録済みユーザーの通知設定には載せない。
const mandatoryEmailNotifications = NOTIFICATION_CATALOG.filter(
  (entry) => entry.mandatory && !isInvitationEmailType(entry.type),
);

/** 通知設定の読み込みplaceholderを表示する。 */
export function NotificationSettingsLoading() {
  return (
    <Stack spacing={1} sx={{ mt: 2 }}>
      <Skeleton height={32} variant="rounded" />
      <Skeleton height={32} variant="rounded" />
    </Stack>
  );
}

/** 通知channelのswitchラベルと保存中表示を返す。 */
function NotificationChannelLabel({ label, saving }: { label: string; saving: boolean }) {
  return (
    <Box sx={{ alignItems: "center", display: "flex", gap: 1 }}>
      <span>{label}</span>
      {saving ? <CircularProgress size={16} /> : null}
    </Box>
  );
}

/** 通知channelのON/OFF切替を表示する。 */
function NotificationChannelSwitch({
  checked,
  disabled,
  label,
  saving,
  onToggle,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  saving: boolean;
  onToggle: (enabled: boolean) => void;
}) {
  return (
    <FormControlLabel
      control={
        <Switch
          checked={checked}
          disabled={disabled}
          onChange={(event) => onToggle(event.target.checked)}
        />
      }
      label={<NotificationChannelLabel label={label} saving={saving} />}
    />
  );
}

/** channel固有の保存エラーを表示する。 */
function NotificationChannelError({
  channel,
  errorFeedback,
}: {
  channel: Channel;
  errorFeedback: { channel: Channel; message: string } | null;
}) {
  if (errorFeedback?.channel !== channel) return null;
  return (
    <Alert severity="error" sx={{ mt: 1 }} variant="outlined">
      {errorFeedback.message}
    </Alert>
  );
}

/** AIレビューのメール通知設定を表示する。 */
export function EmailNotificationSetting({
  errorFeedback,
  savingChannel,
  settings,
  onToggle,
}: {
  errorFeedback: { channel: Channel; message: string } | null;
  savingChannel: Channel | null;
  settings: NotificationSettings;
  onToggle: (channel: Channel, enabled: boolean) => Promise<void>;
}) {
  return (
    <Box>
      <NotificationChannelSwitch
        checked={settings.emailEnabled}
        disabled={savingChannel !== null}
        label="AIレビューのメール通知"
        saving={savingChannel === "email"}
        onToggle={(enabled) => void onToggle("email", enabled)}
      />
      {settings.emailGloballyEnabled === false ? (
        <Alert severity="info" sx={{ mt: 1 }} variant="outlined">
          AIレビューのメール通知は全体設定で停止されています。個人設定はそのまま保存されます。
        </Alert>
      ) : null}
      <NotificationChannelError channel="email" errorFeedback={errorFeedback} />
    </Box>
  );
}

/** AIレビューのLINE通知設定を表示する。 */
export function LineNotificationSetting({
  errorFeedback,
  savingChannel,
  settings,
  onToggle,
}: {
  errorFeedback: { channel: Channel; message: string } | null;
  savingChannel: Channel | null;
  settings: NotificationSettings;
  onToggle: (channel: Channel, enabled: boolean) => Promise<void>;
}) {
  return (
    <Box>
      <NotificationChannelSwitch
        checked={settings.lineEnabled}
        disabled={savingChannel !== null || (!settings.lineLinked && !settings.lineEnabled)}
        label="AIレビューのLINE通知"
        saving={savingChannel === "line"}
        onToggle={(enabled) => void onToggle("line", enabled)}
      />
      {!settings.lineLinked ? (
        <Typography component="p" sx={{ color: "text.secondary", ml: 5.5 }} variant="caption">
          LINEアカウントを連携するとONにできます。連携しても自動ではONになりません。
          通知は連携が有効な間だけ届きます。
        </Typography>
      ) : null}
      {settings.lineGloballyEnabled === false ? (
        <Alert severity="info" sx={{ mt: 1 }} variant="outlined">
          AIレビューのLINE通知は全体設定で停止されています。個人設定はそのまま保存されます。
        </Alert>
      ) : null}
      <NotificationChannelError channel="line" errorFeedback={errorFeedback} />
    </Box>
  );
}

/** 個別停止できない管理メールの一覧を表示する。 */
export function MandatoryEmailNotificationList() {
  return (
    <Box>
      <Typography component="h3" variant="subtitle2">
        個別に停止できないメール
      </Typography>
      <Typography component="p" sx={{ color: "text.secondary", mt: 0.5 }} variant="caption">
        以下のメールはアカウントやグループの管理上必須のため、個別に停止できません。
      </Typography>
      <Box component="ul" sx={{ color: "text.secondary", m: 0, mt: 0.5, pl: 2.5 }}>
        {mandatoryEmailNotifications.map((entry) => (
          <li key={entry.type}>
            <Typography sx={{ color: "text.secondary" }} variant="caption">
              {entry.label}
            </Typography>
          </li>
        ))}
      </Box>
    </Box>
  );
}

/** 通知設定の保存完了を一時表示する。 */
export function NotificationSavedSnackbar({
  message,
  onClose,
}: {
  message: string;
  onClose: () => void;
}) {
  return (
    <Snackbar
      anchorOrigin={{ horizontal: "center", vertical: "bottom" }}
      autoHideDuration={3000}
      onClose={onClose}
      open={message !== ""}
    >
      <Alert aria-live="polite" onClose={onClose} severity="success" variant="outlined">
        {message}
      </Alert>
    </Snackbar>
  );
}
