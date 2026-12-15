import { api } from "../../../../convex/_generated/api";
import { useConvexAuth, useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { PublicStatusPage } from "../../app-shell";
import { AccountDeletionErrorBoundary } from "../components/AccountDeletionErrorBoundary";
import {
  AccountDeletionFailedPanel,
  AccountDeletionLoginRequiredPanel,
  AccountDeletionNotFoundPanel,
  AccountDeletionProcessingPanel,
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
      <PublicStatusPage
        description="退会状況を表示できるか確認しています。"
        label="認証確認中"
        role="status"
        title="ログイン状態を確認しています"
      />
    );
  }
  if (!isAuthenticated) {
    return <AccountDeletionLoginRequiredPanel onGoHome={() => navigate("/")} />;
  }
  if (status === undefined) {
    return (
      <PublicStatusPage
        description="最新の退会処理の状態を確認しています。"
        label="読込中"
        role="status"
        title="退会状況を読み込んでいます"
      />
    );
  }
  if (status === null) {
    return <AccountDeletionNotFoundPanel onBackToSettings={() => navigate("/settings")} />;
  }
  if (status.status === "failed") {
    return <AccountDeletionFailedPanel retry={retry} />;
  }
  return <AccountDeletionProcessingPanel status={status.status} />;
}
