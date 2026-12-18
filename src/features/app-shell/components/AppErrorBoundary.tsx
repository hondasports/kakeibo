import { Component, type ErrorInfo, type ReactNode } from "react";
import { Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { PublicStatusPage } from "./PublicStatusPage";

type AppErrorBoundaryProps = {
  children: ReactNode;
};

type AppErrorBoundaryState = {
  error: Error | null;
};

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("AppErrorBoundary caught an error", error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      const showDetails = import.meta.env.DEV;

      return (
        <PublicStatusPage
          description="再読み込みで直ることがあります。直らないときは、時間をおいてもう一度お試しください。"
          label="エラーが発生しています"
          labelTone="error"
          primaryAction={{ label: "再読み込み", onClick: this.handleReload }}
          role="alert"
          supportingLink={{ label: "ホームへ戻る", href: "/" }}
          title="画面をうまく表示できませんでした"
        >
          {showDetails ? (
            <Typography
              component="pre"
              sx={{
                color: designTokens.color.error.main,
                fontSize: designTokens.typography.caption.fontSize,
                maxWidth: "100%",
                overflow: "auto",
                textAlign: "left",
                whiteSpace: "pre-wrap",
              }}
              variant="body2"
            >
              {this.state.error.message}
            </Typography>
          ) : null}
        </PublicStatusPage>
      );
    }

    return this.props.children;
  }
}
