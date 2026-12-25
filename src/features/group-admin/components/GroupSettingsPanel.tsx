import { useState } from "react";
import { Box, Collapse, Stack, Typography } from "@mui/material";
import { useAuth, useUser } from "@clerk/react";
import { getClerkUserFriendlyDisplayName } from "../../auth";
import { GroupInviteCancelDialog } from "./GroupInviteCancelDialog";
import { GroupRoleChangeDialog } from "./GroupRoleChangeDialog";
import {
  GroupSettingsProvider,
  useGroupSettings,
  useHasGroupSettingsProvider,
} from "./GroupSettingsProvider";
import {
  GroupManagementSections,
  GroupSettingsEmptyState,
  GroupSettingsErrorAlert,
  GroupSettingsLoadingState,
  GroupSettingsSuccessSnackbar,
  GroupSettingsSummaryCard,
} from "./GroupSettingsPanelSections";
import { useGroupSettingsFeedback } from "../hooks/useGroupSettingsFeedback";
import { useGroupInviteManagement } from "../hooks/useGroupInviteManagement";
import { useGroupRenameManagement } from "../hooks/useGroupRenameManagement";
import { useGroupRoleManagement } from "../hooks/useGroupRoleManagement";

type GroupSettingsPanelProps = {
  defaultExpanded?: boolean;
};

function GroupSettingsPanelContent({ defaultExpanded = true }: GroupSettingsPanelProps) {
  const { userId } = useAuth();
  const { user } = useUser();
  const {
    cancelPendingGroupInvitation,
    changeMemberRole,
    group,
    groups,
    inviteMember,
    managementAuditLogs,
    members,
    pendingInvitations,
    setActiveGroup,
    updateGroupName,
  } = useGroupSettings();

  const { error, savingTarget, setError, setSavingTarget, setSnackbar, snackbar } =
    useGroupSettingsFeedback();
  const [isManagementOpen, setIsManagementOpen] = useState(defaultExpanded);

  const invite = useGroupInviteManagement({
    cancelPendingGroupInvitation,
    inviteMember,
    savingTarget,
    setError,
    setSavingTarget,
    setSnackbar,
  });

  const rename = useGroupRenameManagement({
    groupId: group?._id,
    groupName: group?.name,
    setActiveGroup,
    setError,
    setSavingTarget,
    setSnackbar,
    updateGroupName,
  });

  const role = useGroupRoleManagement({
    changeMemberRole,
    savingTarget,
    setError,
    setSavingTarget,
    setSnackbar,
  });

  const ownerCount = members?.filter((member) => member.role === "owner").length ?? 0;

  if (
    group === undefined ||
    members === undefined ||
    groups === undefined ||
    (group?.role === "owner" &&
      (pendingInvitations === undefined || managementAuditLogs === undefined))
  ) {
    return <GroupSettingsLoadingState />;
  }

  if (group === null) {
    return <GroupSettingsEmptyState />;
  }

  const isOwner = group.role === "owner";

  return (
    <>
      <Stack spacing={3}>
        <Box>
          <Typography component="h2" variant="h5">
            グループ
          </Typography>
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            現在のグループとメンバー・招待の状態を確認します。
          </Typography>
        </Box>

        {error ? <GroupSettingsErrorAlert error={error} /> : null}

        <GroupSettingsSummaryCard
          group={group}
          memberCount={members.length}
          pendingInvitationCount={pendingInvitations?.length ?? 0}
          isManagementOpen={isManagementOpen}
          onToggleManagement={() => setIsManagementOpen((open) => !open)}
        />

        <Collapse id="group-management-content" in={isManagementOpen} unmountOnExit>
          <GroupManagementSections
            canSwitchGroups={groups.length > 1}
            currentUserDisplayName={getClerkUserFriendlyDisplayName(user)}
            currentUserId={userId}
            group={group}
            groups={groups}
            invite={invite}
            isOwner={isOwner}
            managementAuditLogs={managementAuditLogs ?? []}
            members={members}
            ownerCount={ownerCount}
            pendingInvitations={pendingInvitations ?? []}
            rename={rename}
            role={role}
            savingTarget={savingTarget}
          />
        </Collapse>
      </Stack>

      <GroupRoleChangeDialog
        onCancel={role.handleCancelRoleChange}
        onConfirm={() => void role.handleConfirmRoleChange()}
        pendingRoleChange={role.pendingRoleChange}
        savingTarget={savingTarget}
      />

      <GroupInviteCancelDialog
        onCancel={invite.handleCancelCancelInvitation}
        onConfirm={() => void invite.handleConfirmCancelInvitation()}
        pendingCancelInvitation={invite.pendingCancelInvitation}
        savingTarget={savingTarget}
      />

      <GroupSettingsSuccessSnackbar snackbar={snackbar} onClose={() => setSnackbar("")} />
    </>
  );
}

export function GroupSettingsPanel(props: GroupSettingsPanelProps) {
  const hasProvider = useHasGroupSettingsProvider();
  if (hasProvider) return <GroupSettingsPanelContent {...props} />;
  return (
    <GroupSettingsProvider>
      <GroupSettingsPanelContent {...props} />
    </GroupSettingsProvider>
  );
}
