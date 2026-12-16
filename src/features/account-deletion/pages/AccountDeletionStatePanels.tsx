import type { ReactNode } from "react";
import { Box, Button, List, ListItem, Stack, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { LEGAL_CONTACT_EMAIL } from "../../app-shell";

const focusRingSx = {
  outline: `2px solid ${designTokens.color.primary.main}`,
  outlineOffset: 2,
} as const;

const quietButtonSx = {
  alignSelf: "flex-start",
  "&.Mui-focusVisible, &:focus-visible": focusRingSx,
  "@media (prefers-reduced-motion: reduce)": {
    transition: "none",
  },
} as const;

/** 退会画面の本文を、枠で囲まない1カラムの静かな流れに揃える。 */
export function AccountDeletionFlowShell({ children }: { children: ReactNode }) {
  return (
    <Box className="app-main account-deletion-flow">
      <Stack spacing={{ xs: 3, md: 4 }} sx={{ maxWidth: 640, width: "100%" }}>
        {children}
      </Stack>
    </Box>
  );
}

/** 退会に迷ったときの問い合わせ先を表示する。 */
export function AccountDeletionSupportNote() {
  const message = `退会できないときや手順が分からないときは、サポート（${LEGAL_CONTACT_EMAIL}）へお問い合わせください。`;
  return (
    <Typography color="text.secondary" variant="body2">
      {message}
    </Typography>
  );
}

export function AccountDeletionBackToSettingsButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      color="inherit"
      disableRipple
      onClick={onClick}
      sx={{ ...quietButtonSx, color: designTokens.color.text.secondary }}
      variant="text"
    >
      設定に戻る
    </Button>
  );
}

/** グループ所属不整合で退会できない状態を表示する。 */
export function AccountDeletionInvariantPanel({ onBack }: { onBack: () => void }) {
  return (
    <AccountDeletionFlowShell>
      <Stack spacing={1}>
        <Typography component="h1" variant="h4">
          アカウントを削除できません
        </Typography>
        <Typography sx={{ fontWeight: 700 }} variant="body1">
          グループの設定に問題があるため、アカウント削除を開始できません。
        </Typography>
      </Stack>
      <AccountDeletionSupportNote />
      <Box>
        <AccountDeletionBackToSettingsButton onClick={onBack} />
      </Box>
    </AccountDeletionFlowShell>
  );
}

/** owner譲渡が必要なグループ一覧を表示する。 */
export function AccountDeletionBlockingGroupsPanel({
  groups,
  error,
  onOpenGroup,
  onBack,
}: {
  groups: Array<{ groupId: string; groupName: string; memberCount: number }>;
  error: string;
  onOpenGroup: (groupId: string) => void;
  onBack: () => void;
}) {
  return (
    <AccountDeletionFlowShell>
      <Stack spacing={1}>
        <Typography component="h1" variant="h4">
          アカウントを削除できません
        </Typography>
        <Typography sx={{ fontWeight: 700 }} variant="body1">
          退会する前に対応が必要なグループがあります。
        </Typography>
        <Typography color="text.secondary" variant="body1">
          あなたが唯一のオーナーになっているグループでは、先に別のメンバーへオーナー権限を譲渡してください。
        </Typography>
      </Stack>

      <Box component="section">
        <Typography component="h2" variant="h6">
          オーナー権限を譲渡するグループ
        </Typography>
        <List role="list" sx={{ listStyle: "none", m: 0, mt: 1, p: 0 }}>
          {groups.map((group) => (
            <ListItem
              key={group.groupId}
              disableGutters
              sx={{
                borderTop: `1px solid ${designTokens.color.border.subtle}`,
                display: "block",
                py: 1.5,
                "&:first-of-type": { borderTop: 0 },
              }}
            >
              <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>
                {group.groupName}
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 0.25 }} variant="body2">
                唯一のオーナーです・メンバー {group.memberCount}人
              </Typography>
              <Button
                disableRipple
                onClick={() => onOpenGroup(group.groupId)}
                sx={{ ...quietButtonSx, mt: 1 }}
                variant="outlined"
              >
                グループ設定を開く
              </Button>
            </ListItem>
          ))}
        </List>
      </Box>

      {error ? (
        <Typography color="error.main" role="alert" variant="body2">
          {error}
        </Typography>
      ) : null}
      <AccountDeletionSupportNote />
      <Box>
        <AccountDeletionBackToSettingsButton onClick={onBack} />
      </Box>
    </AccountDeletionFlowShell>
  );
}
