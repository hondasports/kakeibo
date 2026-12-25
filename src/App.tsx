import { useEffect, useState } from "react";
import { AuthenticateWithRedirectCallback, useAuth } from "@clerk/react";
import { useSignIn } from "@clerk/react/legacy";
import { Alert, Box, Button, Paper, Stack, Typography } from "@mui/material";
import { RouterProvider } from "react-router-dom";
import { useConvexAuth } from "convex/react";
import { getClerkErrorMessage, useInitializeUser, useSignOutState } from "./features/auth";
import { SiteCreditsFooter } from "./features/app-shell";
import { FirstRunSteps } from "./features/first-run";
import { SuzumemoLoadingState } from "./features/ui";
import { router } from "./router";
import { E2eAuthStatusFixture } from "./routing/E2eAuthStatusFixture";
import {
  AccountInitializationFailureScreen,
  AuthCallbackStatusView,
  ConvexAuthFailureScreen,
  E2E_APP_ERROR_BOUNDARY_PATH,
  E2E_AUTH_STATUS_PATH,
  MaintenancePage,
  OAUTH_CALLBACK_PATH,
  shouldShowMaintenancePage,
  shouldUseRouterBeforeAuth,
} from "./features/app-shell";
import "./App.css";

function E2eAppErrorBoundaryTrigger(): never {
  throw new Error("E2E error boundary trigger");
}

function App() {
  const { pending: isSigningOut } = useSignOutState();
  if (isSigningOut) {
    return (
      <SuzumemoLoadingState
        label="ログアウト中"
        message="ログアウトしています。"
        variant="fullscreen"
      />
    );
  }
  const pathname = window.location.pathname;

  if (import.meta.env.DEV && pathname === E2E_APP_ERROR_BOUNDARY_PATH) {
    return <E2eAppErrorBoundaryTrigger />;
  }
  if (import.meta.env.DEV && pathname === E2E_AUTH_STATUS_PATH) {
    return <E2eAuthStatusFixture />;
  }
  if (pathname === OAUTH_CALLBACK_PATH) {
    return <AuthCallbackScreen />;
  }
  if (shouldShowMaintenancePage(pathname)) {
    return <MaintenancePage />;
  }
  if (shouldUseRouterBeforeAuth(pathname)) {
    return <RouterProvider router={router} />;
  }
  return <AuthenticatedApp />;
}

const OAUTH_CALLBACK_STALL_MS = 20000;

function AuthCallbackScreen() {
  const [isStalled, setIsStalled] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setIsStalled(true), OAUTH_CALLBACK_STALL_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <AuthCallbackStatusView isStalled={isStalled}>
      <AuthenticateWithRedirectCallback
        signInFallbackRedirectUrl="/"
        signUpFallbackRedirectUrl="/"
      />
    </AuthCallbackStatusView>
  );
}

function AuthenticatedApp() {
  const { isLoaded, isSignedIn } = useAuth();
  const { isLoading: isConvexAuthLoading, isAuthenticated: isConvexAuthenticated } =
    useConvexAuth();
  const { initializationError, retryInitialization } = useInitializeUser();

  if (!isLoaded) {
    return (
      <SuzumemoLoadingState
        label="ログイン状態を確認中"
        message="ログイン状態を確認しています。"
        variant="fullscreen"
      />
    );
  }

  if (!isSignedIn) {
    return <SignedOutScreen />;
  }

  if (isConvexAuthLoading) {
    return (
      <SuzumemoLoadingState
        label="データ同期を確認中"
        message="データ同期の認証状態を確認しています。"
        variant="fullscreen"
      />
    );
  }

  if (!isConvexAuthenticated) {
    return <ConvexAuthFailureScreen />;
  }

  if (initializationError) {
    return <AccountInitializationFailureScreen onRetry={retryInitialization} />;
  }

  return <RouterProvider router={router} />;
}

function AuthBrand() {
  return (
    <Box
      alt="Suzumemo スズメモ"
      component="img"
      src="/suzumemo-logo-lockup.svg"
      sx={{ display: "block", height: "auto", mx: "auto", width: "min(220px, 72vw)" }}
    />
  );
}

function SignedOutScreen() {
  const { isLoaded, signIn } = useSignIn();
  const [error, setError] = useState("");
  const [isRedirecting, setIsRedirecting] = useState(false);

  const handleGoogleSignIn = async () => {
    if (!isLoaded) return;
    setError("");
    setIsRedirecting(true);
    try {
      await signIn.authenticateWithRedirect({
        redirectUrl: OAUTH_CALLBACK_PATH,
        redirectUrlComplete: "/",
        strategy: "oauth_google",
      });
    } catch (caughtError) {
      setError(
        getClerkErrorMessage(
          caughtError,
          "Googleログインを開始できませんでした。通信状況を確認して、もう一度お試しください。",
          { userFacingOnly: true },
        ),
      );
      setIsRedirecting(false);
    }
  };

  return (
    <Box className="auth-screen">
      <Paper className="auth-panel paper-panel" elevation={0}>
        <Stack spacing={3} sx={{ alignItems: "center", textAlign: "center" }}>
          <AuthBrand />

          <Typography sx={{ fontWeight: 700 }}>小さな支出と日々のメモを、軽く残せます。</Typography>

          <Box>
            <Typography component="p" sx={{ color: "text.secondary", mb: 0.5 }} variant="caption">
              はじめての方は、次の3つで記録を始められます
            </Typography>
            <FirstRunSteps current={1} />
          </Box>

          <Box>
            <Typography sx={{ color: "text.secondary" }} variant="body2">
              招待を受けた方は、同じボタンからGoogleアカウントで登録へ進めます（招待制です）。
            </Typography>
            <Typography sx={{ color: "text.secondary" }} variant="body2">
              ログインまたは登録を進めると、利用規約とプライバシーポリシーに同意したものとみなします。
            </Typography>
          </Box>

          {error ? (
            <Alert severity="error" variant="outlined">
              {error}
            </Alert>
          ) : null}

          <Button
            disabled={!isLoaded || isRedirecting}
            onClick={handleGoogleSignIn}
            size="large"
            variant="contained"
          >
            {isRedirecting ? "Googleへ移動しています" : "Googleでログイン"}
          </Button>

          <SiteCreditsFooter variant="ja" />
        </Stack>
      </Paper>
    </Box>
  );
}

export default App;
