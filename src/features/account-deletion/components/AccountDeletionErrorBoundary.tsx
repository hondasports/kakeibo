import { Component, type ErrorInfo, type ReactNode } from "react";
import type { StatusPageComponent } from "../../ui";
import { PublicStatusPage } from "../../app-shell";

type Props = {
  children: ReactNode;
  component?: StatusPageComponent;
};

type State = {
  error: Error | null;
};

/**
 * 退会関連画面のクエリ失敗を受け止め、再読み込み導線を出す境界。
 * Convex の useQuery は失敗時に throw するため、画面単位で囲う。
 */
export class AccountDeletionErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("AccountDeletionErrorBoundary caught an error", error, errorInfo);
  }

  private handleRetry = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return (
        <PublicStatusPage
          component={this.props.component}
          description="通信状況を確認して、もう一度お試しください。"
          label="読込失敗"
          labelTone="error"
          primaryAction={{ label: "もう一度試す", onClick: this.handleRetry }}
          role="alert"
          title="退会情報を読み込めませんでした"
        />
      );
    }

    return this.props.children;
  }
}
