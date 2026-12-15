import { Typography } from "@mui/material";
import { PublicStatusPage } from "../../app-shell";
import type { useAccountDeletionRetry } from "./useAccountDeletionRetry";

type RetryState = ReturnType<typeof useAccountDeletionRetry>;

/** 退会状況確認に必要なログインを案内する。 */
export function AccountDeletionLoginRequiredPanel({ onGoHome }: { onGoHome: () => void }) {
  return (
    <PublicStatusPage
      description="退会状況を確認するには、削除を開始したアカウントでログインし直してください。"
      label="未認証"
      primaryAction={{ label: "ホームへ戻る", onClick: onGoHome }}
      title="ログインが必要です"
    />
  );
}

/** 退会要求が無い状態を表示する。 */
export function AccountDeletionNotFoundPanel({
  onBackToSettings,
}: {
  onBackToSettings: () => void;
}) {
  return (
    <PublicStatusPage
      description="進行中のアカウント削除処理がありません。設定画面からアカウント削除を開始できます。"
      label="要求なし"
      primaryAction={{ label: "設定に戻る", onClick: onBackToSettings }}
      title="アカウント削除の要求が見つかりません"
    />
  );
}

/** 進行中の退会処理状態を表示する。 */
export function AccountDeletionProcessingPanel({ status }: { status: string }) {
  return (
    <PublicStatusPage
      description={resolveAccountDeletionProcessingDescription(status)}
      label="処理中"
      title={resolveAccountDeletionStatusLabel(status)}
    />
  );
}

/** 退会処理の失敗と再試行操作を表示する。 */
export function AccountDeletionFailedPanel({ retry }: { retry: RetryState }) {
  return (
    <PublicStatusPage
      description="退会処理を完了できませんでした。もう一度試すことができます。"
      label="失敗"
      labelTone="error"
      primaryAction={{
        color: "error",
        disabled: retry.retrying,
        label: retry.retrying ? "再試行を開始しています…" : "もう一度試す",
        onClick: () => void retry.handleRetry(),
      }}
      role="alert"
      title="アカウントを削除できませんでした"
    >
      {retry.retryError ? (
        <Typography color="error.main" variant="body2">
          {retry.retryError}
        </Typography>
      ) : null}
    </PublicStatusPage>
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

function resolveAccountDeletionProcessingDescription(status: string) {
  if (status === "identity_deleted") {
    return "ログイン情報は削除済みです。残りのデータ削除が完了すると、登録されているメールアドレスへお知らせします。このページを閉じても処理は続きます。この処理は取り消せません。";
  }
  if (status === "retry_wait" || status === "finalization_retry_wait") {
    return "一時的な問題があったため、再試行を待っています。このページを閉じても処理は続きます。処理が完了すると、登録されているメールアドレスへお知らせします。この処理は取り消せません。";
  }
  return "退会手続きを進めています。このページを閉じても処理は続きます。処理が完了すると、登録されているメールアドレスへお知らせします。この処理は取り消せません。";
}
