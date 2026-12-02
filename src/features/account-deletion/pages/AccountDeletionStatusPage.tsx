import { api } from "../../../../convex/_generated/api";
import { Box, Paper, Stack, Typography } from "@mui/material";
import { useConvexAuth, useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { SuzumemoLoadingState } from "../../ui";
import { AccountDeletionErrorBoundary } from "../components/AccountDeletionErrorBoundary";
import {
  AccountDeletionFailedPanel,
  AccountDeletionLoginRequiredPanel,
  AccountDeletionNotFoundPanel,
  AccountDeletionProgressPanel,
  resolveAccountDeletionStatusLabel,
} from "./AccountDeletionStatusPanels";
import { useAccountDeletionRetry } from "./useAccountDeletionRetry";

export function AccountDeletionStatusPage() {
  return (
    <AccountDeletionErrorBoundary>
      <AccountDeletionStatusPageContent />
    </AccountDeletionErrorBoundary>
  );
}

// 退会要求が進行中の間は GroupRouteGuard が全画面を退会状況へ戻すため、
// 「設定に戻る」導線は「要求が見つかりません」画面にだけ出す。
function AccountDeletionStatusPageContent() {
  const { isLoading: isConvexAuthLoading, isAuthenticated } = useConvexAuth();
  const status = useQuery(
    api.accountDeletion.getMyAccountDeletionStatus,
    isAuthenticated ? {} : "skip",
  );
  const retry = useAccountDeletionRetry();
  const navigate = useNavigate();

  if (isConvexAuthLoading) {
    return (
      <SuzumemoLoadingState
        label="ログイン状態を確認中"
        message="ログイン状態を確認しています。"
        variant="page"
      />
    );
  }
  if (!isAuthenticated) {
    return <AccountDeletionLoginRequiredPanel onGoHome={() => navigate("/")} />;
  }
  if (status === undefined) {
    return (
      <SuzumemoLoadingState
        label="退会状況を読み込み中"
        message="退会処理の状況を確認しています。"
        variant="page"
      />
    );
  }
  if (status === null) {
    return <AccountDeletionNotFoundPanel onBackToSettings={() => navigate("/settings")} />;
  }

  const failed = status.status === "failed";
  const isRetryWait = status.status === "retry_wait" || status.status === "finalization_retry_wait";
  const isIdentityDeleted = status.status === "identity_deleted";
  const statusLabel = resolveAccountDeletionStatusLabel(status.status);

  return (
    <Box className="app-main">
      <Paper className="settings-ledger" elevation={0}>
        <Stack spacing={2.5}>
          <Typography component="h1" variant="h5">
            {failed ? "アカウントを削除できませんでした" : statusLabel}
          </Typography>
          {failed ? (
            <AccountDeletionFailedPanel retry={retry} />
          ) : (
            <AccountDeletionProgressPanel
              isIdentityDeleted={isIdentityDeleted}
              isRetryWait={isRetryWait}
            />
          )}
        </Stack>
      </Paper>
    </Box>
  );
}
