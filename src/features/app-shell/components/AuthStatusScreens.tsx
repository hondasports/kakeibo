import { useState, type ReactNode } from "react";
import { useClerk } from "@clerk/react";
import { Box } from "@mui/material";
import { SuzumemoLoadingLogo } from "../../ui/components/SuzumemoLoadingLogo";
import { PublicStatusPage } from "./PublicStatusPage";

type AuthCallbackStatusViewProps = {
  isStalled: boolean;
  children?: ReactNode;
};

export function AuthCallbackStatusView({ isStalled, children }: AuthCallbackStatusViewProps) {
  return (
    <Box aria-label="Googleログイン処理中" role="status">
      <PublicStatusPage
        brandVisual={
          <Box sx={{ width: "min(280px, 78vw)" }}>
            <SuzumemoLoadingLogo />
          </Box>
        }
        description={
          isStalled
            ? "ログイン処理に時間がかかっています。この画面が進まない場合は、ログイン画面からもう一度お試しください。"
            : "認証が完了したらSuzumemoに戻ります。"
        }
        label="処理中"
        primaryAction={isStalled ? { label: "ログイン画面に戻る", href: "/" } : undefined}
        title="Googleログインを処理中"
      >
        {children}
      </PublicStatusPage>
    </Box>
  );
}

type AccountInitializationFailureScreenProps = {
  onRetry: () => void;
};

export function AccountInitializationFailureScreen({
  onRetry,
}: AccountInitializationFailureScreenProps) {
  return (
    <PublicStatusPage
      description="通信状況を確認して、もう一度お試しください。"
      label="失敗"
      labelTone="error"
      primaryAction={{ label: "もう一度試す", onClick: onRetry }}
      role="alert"
      title="アカウントの初期化に失敗しました"
    />
  );
}

export function ConvexAuthFailureScreen() {
  const clerk = useClerk();
  const [isSigningOutForRetry, setIsSigningOutForRetry] = useState(false);

  const handleSignOutForRetry = async () => {
    setIsSigningOutForRetry(true);
    try {
      await clerk.signOut({ redirectUrl: "/" });
    } catch (caughtError) {
      console.error("signOut for retry failed:", caughtError);
      window.location.assign("/");
    }
  };

  return (
    <PublicStatusPage
      description="ログインは完了しています。時間をおいて再読み込みするか、一度ログアウトしてログインし直してください。"
      label="失敗"
      labelTone="error"
      primaryAction={{ label: "再読み込み", onClick: () => window.location.reload() }}
      secondaryAction={{
        label: isSigningOutForRetry ? "ログアウトしています" : "ログアウトしてログインし直す",
        onClick: handleSignOutForRetry,
        disabled: isSigningOutForRetry,
      }}
      role="alert"
      title="データ同期の準備に失敗しました"
    />
  );
}
