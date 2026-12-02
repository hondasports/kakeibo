import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useUser } from "@clerk/react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  List,
  ListItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { SuzumemoLoadingState } from "../../ui";
import { AccountDeletionErrorBoundary } from "../components/AccountDeletionErrorBoundary";
import { useAccountDeletionSubmit } from "./useAccountDeletionSubmit";
import {
  AccountDeletionBlockingGroupsPanel,
  AccountDeletionInvariantPanel,
  AccountDeletionBackToSettingsButton,
} from "./AccountDeletionStatePanels";

export function AccountDeletionPage() {
  return (
    <AccountDeletionErrorBoundary>
      <AccountDeletionPageContent />
    </AccountDeletionErrorBoundary>
  );
}

function AccountDeletionPageContent() {
  const preview = useQuery(api.accountDeletion.getAccountDeletionPreview);
  const setActiveGroup = useMutation(api.groups.mutations.setActiveGroup);
  const { user } = useUser();
  const accountEmail = user?.primaryEmailAddress?.emailAddress ?? "";
  const navigate = useNavigate();
  const [confirmationText, setConfirmationText] = useState("");
  const [confirmationEmail, setConfirmationEmail] = useState("");
  const { error, setError, submitting, submitDeletion } = useAccountDeletionSubmit();
  const backToSettings = () => navigate("/settings");
  if (preview === undefined)
    return (
      <SuzumemoLoadingState
        label="退会情報を読み込み中"
        message="退会の影響範囲を確認しています。"
        variant="page"
      />
    );
  if (preview.errorCode === "GROUP_MEMBERSHIP_INVARIANT")
    return <AccountDeletionInvariantPanel onBack={backToSettings} />;
  if (!preview.canDelete)
    return (
      <AccountDeletionBlockingGroupsPanel
        groups={preview.blockingGroups}
        error={error}
        onOpenGroup={(groupId) => {
          void (async () => {
            try {
              await setActiveGroup({ groupId: groupId as never });
              navigate("/settings");
            } catch {
              setError("グループを切り替えられませんでした。もう一度お試しください。");
            }
          })();
        }}
        onBack={backToSettings}
      />
    );
  const normalizedEmail = confirmationEmail.trim().toLowerCase();
  const emailMatches = accountEmail === "" || normalizedEmail === accountEmail.toLowerCase();
  const canSubmit = confirmationText === "削除" && emailMatches;
  return (
    <Box className="app-main">
      <Paper className="settings-ledger" elevation={0}>
        <Stack spacing={2.5}>
          <Typography component="h1" variant="h5">
            アカウントを削除します
          </Typography>
          <Alert severity="warning">
            Suzumemoのアカウントを完全に削除します。この操作は取り消せません。
          </Alert>
          {preview.groupsToLeave.length > 0 ? (
            <Box>
              <Typography variant="h6">以下の共有グループから外れます</Typography>
              <List>
                {preview.groupsToLeave.map((group) => (
                  <ListItem key={group.groupId} disableGutters>
                    ・{group.groupName}
                  </ListItem>
                ))}
              </List>
              <Typography color="text.secondary" variant="body2">
                これらのグループに登録されている家計データは削除されません。
              </Typography>
            </Box>
          ) : null}
          {preview.groupsToDelete.length > 0 ? (
            <Box>
              <Typography variant="h6">以下のグループと家計データは完全に削除されます</Typography>
              <List>
                {preview.groupsToDelete.map((group) => (
                  <ListItem key={group.groupId} disableGutters>
                    ・{group.groupName}
                  </ListItem>
                ))}
              </List>
              <Typography color="text.secondary" variant="body2">
                支出、収入、カテゴリ、レシート画像、AI下書きなどの関連データも削除され、復元できません。
              </Typography>
            </Box>
          ) : null}
          <Typography color="text.secondary">
            Suzumemoのアカウントとログイン情報も削除されます。退会完了後は、現在のアカウントでログインできません。
          </Typography>
          <TextField
            helperText="誤操作を防ぐため「削除」と入力してください"
            label="確認用入力"
            onChange={(event) => setConfirmationText(event.target.value)}
            value={confirmationText}
          />
          {accountEmail !== "" ? (
            <TextField
              helperText="誤操作を防ぐため、ログイン中のメールアドレスを入力してください"
              label="メールアドレス入力"
              onChange={(event) => setConfirmationEmail(event.target.value)}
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
            onClick={() => void submitDeletion(confirmationText)}
            variant="contained"
          >
            {submitting ? <CircularProgress color="inherit" size={20} /> : "アカウントを削除する"}
          </Button>
          <AccountDeletionBackToSettingsButton onClick={backToSettings} />
        </Stack>
      </Paper>
    </Box>
  );
}
