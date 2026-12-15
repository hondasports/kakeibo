import {
  AccountInitializationFailureScreen,
  AuthCallbackStatusView,
  ConvexAuthFailureScreen,
} from "../features/app-shell";
import { SuzumemoLoadingState } from "../features/ui/components/SuzumemoLoadingState";

/**
 * 認証状態画面のブラウザレイアウト確認用fixture。
 * 本番の認証状態を外部から作れないため、画面コンポーネントだけを再現する。
 */
export function E2eAuthStatusFixture() {
  const state = new URLSearchParams(window.location.search).get("state") ?? "sync-failure";

  if (state === "callback") {
    return <AuthCallbackStatusView isStalled={false} />;
  }
  if (state === "callback-stalled") {
    return <AuthCallbackStatusView isStalled />;
  }
  if (state === "initialization-failure") {
    return <AccountInitializationFailureScreen onRetry={() => undefined} />;
  }
  if (state === "loading") {
    return (
      <SuzumemoLoadingState
        label="データ同期を確認中"
        message="データ同期の認証状態を確認しています。"
        variant="fullscreen"
      />
    );
  }
  return <ConvexAuthFailureScreen />;
}
