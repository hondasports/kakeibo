import { Alert, Box, Button, List, ListItem, Paper, Stack, Typography } from "@mui/material";
import { LEGAL_CONTACT_EMAIL } from "../../app-shell";

export function AccountDeletionBackToSettingsButton({ onClick }: { onClick: () => void }) {
  return (
    <Button onClick={onClick} sx={{ alignSelf: "flex-start" }} variant="outlined">
      設定に戻る
    </Button>
  );
}

/** グループ所属不整合で退会できない状態を表示する。 */
export function AccountDeletionInvariantPanel({ onBack }: { onBack: () => void }) {
  return (
    <Box className="app-main">
      <Paper className="settings-ledger" elevation={0}>
        <Stack spacing={2.5}>
          <Typography component="h1" variant="h5">
            アカウントを削除できません
          </Typography>
          <Alert severity="error">
            グループの設定に問題があるため、アカウント削除を開始できません。サポート（
            {LEGAL_CONTACT_EMAIL}）へお問い合わせください。
          </Alert>
          <AccountDeletionBackToSettingsButton onClick={onBack} />
        </Stack>
      </Paper>
    </Box>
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
    <Box className="app-main">
      <Paper className="settings-ledger" elevation={0}>
        <Stack spacing={2.5}>
          <Typography component="h1" variant="h5">
            アカウントを削除できません
          </Typography>
          <Typography color="text.secondary">
            退会する前に対応が必要なグループがあります。あなたが唯一のオーナーになっているグループでは、先に別のメンバーへオーナー権限を譲渡してください。
          </Typography>
          <List>
            {groups.map((group) => (
              <ListItem key={group.groupId} disableGutters>
                <Stack spacing={0.5} sx={{ width: "100%" }}>
                  <Typography>{group.groupName}</Typography>
                  <Typography color="text.secondary" variant="body2">
                    唯一のオーナーです・メンバー {group.memberCount}人
                  </Typography>
                  <Button
                    onClick={() => onOpenGroup(group.groupId)}
                    sx={{ alignSelf: "flex-start" }}
                    variant="outlined"
                  >
                    グループ設定を開く
                  </Button>
                </Stack>
              </ListItem>
            ))}
          </List>
          {error ? <Alert severity="error">{error}</Alert> : null}
          <AccountDeletionBackToSettingsButton onClick={onBack} />
        </Stack>
      </Paper>
    </Box>
  );
}
