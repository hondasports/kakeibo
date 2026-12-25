import CloseIcon from "@mui/icons-material/Close";
import type { SaveFeedbackSeverity } from "../feedback";
import { Alert, IconButton, Stack, Typography } from "@mui/material";
import { useEffect, useRef, type ReactNode } from "react";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../focusVisibleSx";

function CloseFeedbackButton({ onClose }: { onClose: () => void }) {
  return (
    <IconButton
      aria-label="閉じる"
      color="inherit"
      onClick={onClose}
      size="small"
      sx={{
        ...focusVisibleOutlineSx,
        minHeight: designTokens.size.buttonMinHeightSp,
        minWidth: designTokens.size.buttonMinHeightSp,
      }}
    >
      <CloseIcon fontSize="small" />
    </IconButton>
  );
}

function FeedbackActions({ action, onClose }: { action?: ReactNode; onClose: () => void }) {
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", flexShrink: 0 }}>
      {action}
      <CloseFeedbackButton onClose={onClose} />
    </Stack>
  );
}

function useSaveFeedbackAutoHide({
  autoHideDuration,
  message,
  onClose,
  resetKey,
  severity,
}: {
  autoHideDuration?: number;
  message: string;
  onClose: () => void;
  resetKey: unknown;
  severity: SaveFeedbackSeverity;
}) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (severity !== "success" || autoHideDuration === undefined) {
      return;
    }
    const timeoutId = window.setTimeout(() => onCloseRef.current(), autoHideDuration);
    return () => window.clearTimeout(timeoutId);
  }, [autoHideDuration, message, resetKey, severity]);
}

/** 保存や登録の成功を静かな1行で、失敗を強いAlertで示す共通フィードバック。 */
export function SaveFeedbackLine({
  action,
  autoHideDuration,
  message,
  onClose,
  resetKey,
  severity,
}: {
  action?: ReactNode;
  autoHideDuration?: number;
  message: string;
  onClose: () => void;
  resetKey: unknown;
  severity: SaveFeedbackSeverity;
}) {
  useSaveFeedbackAutoHide({ autoHideDuration, message, onClose, resetKey, severity });

  if (severity === "error") {
    return (
      <Alert
        action={<FeedbackActions action={action} onClose={onClose} />}
        severity="error"
        sx={{ overflowWrap: "anywhere", whiteSpace: "pre-line", width: "100%" }}
        variant="outlined"
      >
        {message}
      </Alert>
    );
  }

  return (
    <Stack
      direction="row"
      role="status"
      spacing={1}
      sx={{
        alignItems: "center",
        color: designTokens.color.text.secondary,
        minWidth: 0,
        width: "100%",
      }}
    >
      <Typography
        component="div"
        sx={{
          color: "text.secondary",
          flexGrow: 1,
          minWidth: 0,
          overflowWrap: "anywhere",
          whiteSpace: "pre-line",
        }}
        variant="body2"
      >
        {message}
      </Typography>
      <FeedbackActions action={action} onClose={onClose} />
    </Stack>
  );
}
