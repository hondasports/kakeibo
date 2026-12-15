import { useId } from "react";
import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";

export function SystemAdminPageFrame({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Stack spacing={3}>
      <Box>
        <Typography component="h2" variant="h4">
          {title}
        </Typography>
        {description ? (
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {description}
          </Typography>
        ) : null}
      </Box>
      {children}
    </Stack>
  );
}

/**
 * 画面内の1セクションをh3見出しつきで示す。
 * 枠付きPaperではなく、見出しの大きさ・太さで階層を伝える。
 */
export function SystemAdminSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const headingId = useId();
  return (
    <Box component="section" aria-labelledby={headingId}>
      <Typography component="h3" id={headingId} variant="h5">
        {title}
      </Typography>
      <Box sx={{ mt: 1.5 }}>{children}</Box>
    </Box>
  );
}

/**
 * 台帳行の一覧。`listStyle: none` で見た目の箇条書きを消す分、
 * `role="list"` で支援技術へ一覧であることを伝える。
 */
export function SystemAdminLedgerList({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Box
      aria-label={label}
      component="ul"
      role="list"
      sx={{ display: "grid", listStyle: "none", m: 0, p: 0 }}
    >
      {children}
    </Box>
  );
}

/** 台帳の1行。行の境は色の細線だけで示し、枠や影で囲わない。 */
export function SystemAdminLedgerRow({ children }: { children: React.ReactNode }) {
  return (
    <Box
      component="li"
      sx={{
        borderBottom: "1px solid",
        borderColor: "divider",
        py: 1.5,
        "&:last-child": { borderBottom: 0 },
      }}
    >
      {children}
    </Box>
  );
}

/** 台帳行の見出し。行の主題をh4で示す。 */
export function SystemAdminLedgerRowHeading({ children }: { children: React.ReactNode }) {
  return (
    <Typography component="h4" variant="h6">
      {children}
    </Typography>
  );
}

export function SystemAdminErrorState({ onRetry }: { onRetry?: () => void }) {
  return (
    <Alert
      action={onRetry ? <Button onClick={onRetry}>再試行</Button> : undefined}
      severity="error"
      variant="outlined"
    >
      管理情報を読み込めませんでした。時間をおいて再試行してください。
    </Alert>
  );
}

export function SystemAdminEmptyState({ message }: { message: string }) {
  return (
    <Box
      sx={{
        border: "1px dashed",
        borderColor: "divider",
        borderRadius: 1,
        p: 4,
        textAlign: "center",
      }}
    >
      <Typography color="text.secondary">{message}</Typography>
    </Box>
  );
}

export function SystemAdminBackLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Button component={RouterLink} to={to} variant="text">
      {children}
    </Button>
  );
}
