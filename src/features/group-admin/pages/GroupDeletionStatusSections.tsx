import { Alert, Button, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { StatusPageShell, SuzumemoLoadingState } from "../../ui";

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
    <StatusPageShell
      bottomContent={
        primaryAction ? (
          <Button
            color={primaryAction.color ?? "primary"}
            disabled={primaryAction.disabled}
            disableElevation
            onClick={primaryAction.onClick}
            size="large"
            sx={primaryActionSx}
            variant="contained"
          >
            {primaryAction.label}
          </Button>
        ) : null
      }
      component="main"
      description={description}
      label={label}
      labelTone={labelTone}
      live={live}
      title={title}
    >
      {children}
    </StatusPageShell>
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
