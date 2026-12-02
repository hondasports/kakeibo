import { Alert, Box, Button, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";

/** 画面全体を設定帳票の紙面レイアウトで包む。 */
export function GroupDeletionStatusPaper({ children }: { children: ReactNode }) {
  return (
    <Box className="app-main">
      <Paper className="settings-ledger" elevation={0}>
        <Stack spacing={2.5}>{children}</Stack>
      </Paper>
    </Box>
  );
}

/** 削除要求が見つからない場合の案内を表示する。 */
export function GroupDeletionMissingRequest({
  groupsLoading,
  hasGroups,
  onNavigate,
}: {
  groupsLoading: boolean;
  hasGroups: boolean;
  onNavigate: () => void;
}) {
  return (
    <GroupDeletionStatusPaper>
      <Typography component="h1" variant="h5">
        グループ削除の要求が見つかりません
      </Typography>
      <Typography color="text.secondary">
        この削除状況を表示できません。URLまたはログイン中のアカウントをご確認ください。
      </Typography>
      <Button disabled={groupsLoading} onClick={onNavigate} variant="contained">
        {hasGroups ? "グループ選択へ進む" : "新しいグループを作成する"}
      </Button>
    </GroupDeletionStatusPaper>
  );
}

/** 削除状況の読み込み中を表示する。 */
export function GroupDeletionStatusLoading() {
  return (
    <Box className="app-main" role="status">
      <CircularProgress aria-label="グループ削除状況を読み込み中" />
    </Box>
  );
}

/** 失敗した削除の説明と再開操作を表示する。 */
export function GroupDeletionFailureActions({
  retryError,
  retrying,
  onRetry,
}: {
  retryError: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <>
      <Alert severity="error">
        削除を完了できませんでした。グループは利用できない状態のままです。
      </Alert>
      {retryError ? <Alert severity="error">{retryError}</Alert> : null}
      <Button color="error" disabled={retrying} onClick={onRetry} variant="contained">
        {retrying ? <CircularProgress color="inherit" size={20} /> : "削除を再開する"}
      </Button>
    </>
  );
}

/** 完了後のグループ移動操作を表示する。 */
export function GroupDeletionCompletedActions({
  groupsLoading,
  hasGroups,
  onNavigate,
}: {
  groupsLoading: boolean;
  hasGroups: boolean;
  onNavigate: () => void;
}) {
  return (
    <Button disabled={groupsLoading} onClick={onNavigate} variant="contained">
      {hasGroups ? "グループ選択へ進む" : "新しいグループを作成する"}
    </Button>
  );
}

/** 実行中削除の進行説明を表示する。 */
export function GroupDeletionProgressNotice() {
  return (
    <>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
        <CircularProgress aria-label="削除を処理中" size={24} />
        <Typography color="text.secondary">
          完全削除はバックグラウンドで進みます。この画面を閉じても処理は継続します。
        </Typography>
      </Stack>
      <Typography color="text.secondary">この処理は取り消し・復元できません。</Typography>
    </>
  );
}
