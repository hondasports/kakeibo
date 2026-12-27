import { Component, type ErrorInfo, type ReactNode } from "react";
import { Alert, Box, Button, Paper, Stack, Typography } from "@mui/material";

type Props = {
  onReset: () => void;
  children: ReactNode;
};

type State = {
  hasError: boolean;
  message: string;
};

/** Catches render-time Convex query errors (such as expired capabilities) so the Lab can recover cleanly. */
export class LabErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : "予期しないエラーが発生しました。",
    };
  }

  componentDidCatch(_error: unknown, _info: ErrorInfo) {
    // Error details are shown in the recovery UI; avoid logging sensitive data.
  }

  handleRecover = () => {
    this.props.onReset();
    this.setState({ hasError: false, message: "" });
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <Box
        sx={{
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          p: 2,
          bgcolor: "background.default",
        }}
      >
        <Paper variant="outlined" sx={{ maxWidth: 480, width: "100%", p: 3 }}>
          <Stack spacing={2}>
            <Typography variant="h6">
              セッションの有効期限が切れたか、接続エラーが発生しました
            </Typography>
            <Alert severity="warning">
              保存済みのローカル認証情報またはセッションを初期化して、架空レシートからやり直せます。
            </Alert>
            {this.state.message && (
              <Typography variant="caption" color="text.secondary" sx={{ wordBreak: "break-word" }}>
                {this.state.message}
              </Typography>
            )}
            <Button
              variant="contained"
              data-testid="lab-error-recover"
              onClick={this.handleRecover}
            >
              認証とセッションを初期化してやり直す
            </Button>
          </Stack>
        </Paper>
      </Box>
    );
  }
}
