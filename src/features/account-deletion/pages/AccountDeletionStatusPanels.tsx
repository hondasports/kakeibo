import { Alert, Box, Button, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import type { useAccountDeletionRetry } from "./useAccountDeletionRetry";

type RetryState = ReturnType<typeof useAccountDeletionRetry>;

/** 設定画面へ戻る操作を表示する。 */
function BackToSettingsButton({ onClick }: { onClick: () => void }) {
  return (
    <Button onClick={onClick} sx={{ alignSelf: "flex-start" }} variant="outlined">
      設定に戻る
    </Button>
  );
}

/** 退会状況確認に必要なログインを案内する。 */
export function AccountDeletionLoginRequiredPanel({ onGoHome }: { onGoHome: () => void }) {
  return (
    <Box className="app-main">
      <Paper className="settings-ledger" elevation={0}>
        <Stack spacing={2.5}>
          <Typography component="h1" variant="h5">
            ログインが必要です
          </Typography>
          <Typography color="text.secondary">
            退会状況を確認するには、削除を開始したアカウントでログインし直してください。
          </Typography>
          <Button onClick={onGoHome} sx={{ alignSelf: "flex-start" }} variant="outlined">
            ホームへ戻る
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}

/** 退会要求が無い状態を表示する。 */
export function AccountDeletionNotFoundPanel({
  onBackToSettings,
}: {
  onBackToSettings: () => void;
}) {
  return (
    <Box className="app-main">
      <Paper className="settings-ledger" elevation={0}>
        <Stack spacing={2.5}>
          <Typography component="h1" variant="h5">
            アカウント削除の要求が見つかりません
          </Typography>
          <Typography color="text.secondary">
            進行中のアカウント削除処理がありません。設定画面からアカウント削除を開始できます。
          </Typography>
          <BackToSettingsButton onClick={onBackToSettings} />
        </Stack>
      </Paper>
    </Box>
  );
}

/** 退会処理の失敗と再試行操作を表示する。 */
export function AccountDeletionFailedPanel({ retry }: { retry: RetryState }) {
  return (
    <>
      <Alert severity="error">退会処理を完了できませんでした。もう一度試すことができます。</Alert>
      {retry.retryError ? <Alert severity="error">{retry.retryError}</Alert> : null}
      <Button
        color="error"
        disabled={retry.retrying}
        onClick={() => void retry.handleRetry()}
        sx={{ alignSelf: "flex-start" }}
        variant="contained"
      >
        {retry.retrying ? <CircularProgress color="inherit" size={20} /> : "もう一度試す"}
      </Button>
    </>
  );
}

/** 進行中の退会処理状態を説明する。 */
export function AccountDeletionProgressPanel({
  isIdentityDeleted,
  isRetryWait,
}: {
  isIdentityDeleted: boolean;
  isRetryWait: boolean;
}) {
  return (
    <>
      <Typography color="text.secondary">
        {isRetryWait
          ? "一時的な問題があったため、再試行を待っています。"
          : "退会手続きを進めています。処理が完了すると、登録されているメールアドレスへお知らせします。"}
      </Typography>
      <Typography color="text.secondary">
        このページを閉じても処理は続きます。この処理は取り消せません。
      </Typography>
      {isIdentityDeleted ? (
        <Typography color="text.secondary">
          ログイン情報は削除済みです。残りのデータ削除が完了すると、登録されているメールアドレスへお知らせします。
        </Typography>
      ) : null}
    </>
  );
}

/** 退会処理状態の表示文言を返す。 */
export function resolveAccountDeletionStatusLabel(status: string) {
  return status === "preparing_groups"
    ? "グループの削除準備をしています"
    : status === "purging_groups"
      ? "グループデータを削除しています"
      : status === "retry_wait" || status === "finalization_retry_wait"
        ? "再試行を待っています"
        : status === "identity_deleted"
          ? "ログイン情報の削除が完了しました"
          : "アカウントを削除しています";
}
