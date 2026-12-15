import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { SuzumemoLoadingState } from "../../ui";

type GroupDeletionStatusLabelTone = "neutral" | "error";

type GroupDeletionStatusPrimaryAction = {
  label: string;
  onClick: () => void;
  color?: "primary" | "error";
  disabled?: boolean;
};

const focusVisibleSx = {
  "&.Mui-focusVisible, &:focus-visible": {
    outline: "2px solid",
    outlineColor: "primary.main",
    outlineOffset: "2px",
  },
} as const;

const reducedMotionSx = {
  "@media (prefers-reduced-motion: reduce)": {
    transition: "none",
  },
} as const;

const primaryActionSx = {
  minHeight: 44,
  px: 3,
  width: { xs: "100%", sm: "auto" },
  ...focusVisibleSx,
  ...reducedMotionSx,
} as const;

/** 状態画面の先頭に置くSuzumemoのロゴ。 */
function GroupDeletionStatusBrand() {
  return (
    <Box
      alt="Suzumemo スズメモ"
      component="img"
      src="/suzumemo-logo-lockup.svg"
      sx={{
        display: "block",
        height: "auto",
        width: "min(180px, 60vw)",
      }}
    />
  );
}

/** グループ削除状況を、枠や影に頼らない中央寄せの状態画面として包む。 */
export function GroupDeletionStatusShell({
  label,
  labelTone = "neutral",
  title,
  description,
  primaryAction,
  live = false,
  children,
}: {
  label: string;
  labelTone?: GroupDeletionStatusLabelTone;
  title: string;
  description: string;
  primaryAction?: GroupDeletionStatusPrimaryAction;
  live?: boolean;
  children?: ReactNode;
}) {
  return (
    <Box className="auth-screen" component="main">
      <Stack
        spacing={{ xs: 3, sm: 4 }}
        sx={{
          alignItems: "center",
          textAlign: "center",
          width: "min(100%, 560px)",
        }}
      >
        <GroupDeletionStatusBrand />
        <Stack
          spacing={2.5}
          sx={{ alignItems: "center", width: "100%" }}
          {...(live ? { "aria-atomic": true, "aria-live": "polite" } : {})}
        >
          <Stack spacing={1.25} sx={{ width: "100%" }}>
            <Typography
              component="p"
              sx={{
                color: labelTone === "error" ? "error.main" : "text.secondary",
                fontWeight: 700,
              }}
              variant="caption"
            >
              {label}
            </Typography>
            <Typography component="h1" variant="h4">
              {title}
            </Typography>
            <Typography color="text.secondary" variant="body1">
              {description}
            </Typography>
          </Stack>
          {children}
          {primaryAction ? (
            <Button
              color={primaryAction.color ?? "primary"}
              disabled={primaryAction.disabled}
              disableElevation
              disableRipple
              onClick={primaryAction.onClick}
              size="large"
              sx={primaryActionSx}
              variant="contained"
            >
              {primaryAction.label}
            </Button>
          ) : null}
        </Stack>
      </Stack>
    </Box>
  );
}

/** 削除対象のグループ名を長い名前でも折り返して表示する。 */
export function GroupDeletionTargetGroup({ groupName }: { groupName: string }) {
  return (
    <Stack spacing={0.5} sx={{ width: "100%" }}>
      <Typography color="text.secondary" variant="caption">
        対象グループ
      </Typography>
      <Typography component="p" sx={{ fontWeight: 700, overflowWrap: "anywhere" }} variant="h6">
        {groupName}
      </Typography>
    </Stack>
  );
}

/** 状態ごとの補足と、再開操作の失敗だけを表示する。 */
export function GroupDeletionStatusDetail({
  retryError,
  status,
}: {
  retryError: string;
  status: string;
}) {
  if (status === "failed") {
    return (
      <>
        <Typography color="text.secondary" variant="body2">
          この処理は取り消し・復元できません。再開しても、削除済みのデータは戻りません。
        </Typography>
        {retryError ? (
          <Alert severity="error" sx={{ textAlign: "left", width: "100%" }} variant="outlined">
            {retryError}
          </Alert>
        ) : null}
      </>
    );
  }
  if (status === "completed") return null;
  return (
    <Typography color="text.secondary" variant="body2">
      この画面を閉じても処理は続きます。この処理は取り消し・復元できません。
    </Typography>
  );
}

/** 削除要求が見つからない場合の案内を表示する。 */
export function GroupDeletionMissingRequest({
  groupsLoading,
  hasGroups,
  onNavigate,
}: {
  groupsLoading: boolean;
  hasGroups: boolean;
  onNavigate: () => void;
}) {
  return (
    <GroupDeletionStatusShell
      description="この削除状況を表示できません。URLまたはログイン中のアカウントをご確認ください。"
      label="削除状況を確認できません"
      primaryAction={{
        disabled: groupsLoading,
        label: hasGroups ? "グループ選択へ進む" : "新しいグループを作成する",
        onClick: onNavigate,
      }}
      title="グループ削除の要求が見つかりません"
    />
  );
}

/** 削除状況の読み込み中を表示する。 */
export function GroupDeletionStatusLoading() {
  return (
    <SuzumemoLoadingState
      label="グループ削除状況を読み込み中"
      message="グループ削除の状況を確認しています。"
      variant="fullscreen"
    />
  );
}
