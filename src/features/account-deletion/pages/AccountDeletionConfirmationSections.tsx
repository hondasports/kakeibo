import {
  Alert,
  Box,
  Button,
  CircularProgress,
  List,
  ListItem,
  TextField,
  Typography,
} from "@mui/material";
import { AccountDeletionBackToSettingsButton } from "./AccountDeletionStatePanels";

type DeletionGroup = { groupId: string; groupName: string };

/** 退会で外れる共有グループの影響を表示する。 */
function AccountDeletionLeavingGroups({ groups }: { groups: DeletionGroup[] }) {
  if (groups.length === 0) return null;
  return (
    <Box>
      <Typography variant="h6">以下の共有グループから外れます</Typography>
      <List>
        {groups.map((group) => (
          <ListItem key={group.groupId} disableGutters>
            ・{group.groupName}
          </ListItem>
        ))}
      </List>
      <Typography color="text.secondary" variant="body2">
        これらのグループに登録されている家計データは削除されません。
      </Typography>
    </Box>
  );
}

/** 退会で完全削除されるグループの影響を表示する。 */
function AccountDeletionDeletingGroups({ groups }: { groups: DeletionGroup[] }) {
  if (groups.length === 0) return null;
  return (
    <Box>
      <Typography variant="h6">以下のグループと家計データは完全に削除されます</Typography>
      <List>
        {groups.map((group) => (
          <ListItem key={group.groupId} disableGutters>
            ・{group.groupName}
          </ListItem>
        ))}
      </List>
      <Typography color="text.secondary" variant="body2">
        支出、収入、カテゴリ、レシート画像、AI下書きなどの関連データも削除され、復元できません。
      </Typography>
    </Box>
  );
}

/** 退会で影響を受けるグループとデータ範囲を表示する。 */
export function AccountDeletionImpactSections({
  groupsToDelete,
  groupsToLeave,
}: {
  groupsToDelete: DeletionGroup[];
  groupsToLeave: DeletionGroup[];
}) {
  return (
    <>
      <AccountDeletionLeavingGroups groups={groupsToLeave} />
      <AccountDeletionDeletingGroups groups={groupsToDelete} />
      <Typography color="text.secondary">
        Suzumemoのアカウントとログイン情報も削除されます。退会完了後は、現在のアカウントでログインできません。
      </Typography>
    </>
  );
}

/** 退会実行の確認入力と操作を表示する。 */
export function AccountDeletionConfirmationForm({
  accountEmail,
  canSubmit,
  confirmationEmail,
  confirmationText,
  error,
  submitting,
  onBack,
  onConfirmationEmailChange,
  onConfirmationTextChange,
  onSubmit,
}: {
  accountEmail: string;
  canSubmit: boolean;
  confirmationEmail: string;
  confirmationText: string;
  error: string;
  submitting: boolean;
  onBack: () => void;
  onConfirmationEmailChange: (value: string) => void;
  onConfirmationTextChange: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <>
      <TextField
        helperText="誤操作を防ぐため「削除」と入力してください"
        label="確認用入力"
        onChange={(event) => onConfirmationTextChange(event.target.value)}
        value={confirmationText}
      />
      {accountEmail !== "" ? (
        <TextField
          helperText="誤操作を防ぐため、ログイン中のメールアドレスを入力してください"
          label="メールアドレス入力"
          onChange={(event) => onConfirmationEmailChange(event.target.value)}
          type="email"
          value={confirmationEmail}
        />
      ) : null}
      <Typography color="text.secondary" variant="body2">
        本人確認の画面は英語で表示され、登録メールアドレスに届くコードの入力を求められる場合があります。
      </Typography>
      {error ? <Alert severity="error">{error}</Alert> : null}
      <Button
        color="error"
        disabled={!canSubmit || submitting}
        onClick={onSubmit}
        variant="contained"
      >
        {submitting ? <CircularProgress color="inherit" size={20} /> : "アカウントを削除する"}
      </Button>
      <AccountDeletionBackToSettingsButton onClick={onBack} />
    </>
  );
}
