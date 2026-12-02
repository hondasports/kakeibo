import { api } from "../../../../convex/_generated/api";
import { useUser } from "@clerk/react";
import { Alert, Box, Paper, Stack, Typography } from "@mui/material";
import { useMutation, useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { SuzumemoLoadingState } from "../../ui";
import { AccountDeletionErrorBoundary } from "../components/AccountDeletionErrorBoundary";
import { useAccountDeletionSubmit } from "./useAccountDeletionSubmit";
import {
  AccountDeletionBlockingGroupsPanel,
  AccountDeletionInvariantPanel,
} from "./AccountDeletionStatePanels";
import {
  AccountDeletionConfirmationForm,
  AccountDeletionImpactSections,
} from "./AccountDeletionConfirmationSections";
import { useAccountDeletionConfirmation } from "./useAccountDeletionConfirmation";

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
  const {
    canSubmit,
    confirmationEmail,
    confirmationText,
    setConfirmationEmail,
    setConfirmationText,
  } = useAccountDeletionConfirmation(accountEmail);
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
          <AccountDeletionImpactSections
            groupsToDelete={preview.groupsToDelete}
            groupsToLeave={preview.groupsToLeave}
          />
          <AccountDeletionConfirmationForm
            accountEmail={accountEmail}
            canSubmit={canSubmit}
            confirmationEmail={confirmationEmail}
            confirmationText={confirmationText}
            error={error}
            submitting={submitting}
            onBack={backToSettings}
            onConfirmationEmailChange={setConfirmationEmail}
            onConfirmationTextChange={setConfirmationText}
            onSubmit={() => void submitDeletion(confirmationText)}
          />
        </Stack>
      </Paper>
    </Box>
  );
}
