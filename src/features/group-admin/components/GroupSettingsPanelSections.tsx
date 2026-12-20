import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Divider,
  Snackbar,
  Stack,
  Typography,
} from "@mui/material";
import { formatGroupRoleLabel } from "../../../../lib/domain/groups/role";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import { useGroupInviteManagement } from "../hooks/useGroupInviteManagement";
import { useGroupRenameManagement } from "../hooks/useGroupRenameManagement";
import { useGroupRoleManagement } from "../hooks/useGroupRoleManagement";
import { GroupInviteSection } from "./GroupInviteSection";
import { GroupManagementAuditLogList } from "./GroupManagementAuditLogList";
import { GroupMemberList } from "./GroupMemberList";
import { GroupRenameSection } from "./GroupRenameSection";
import { GroupSettingsSection } from "./GroupSettingsSection";
import { useGroupSettings } from "./GroupSettingsProvider";

type GroupSettingsData = ReturnType<typeof useGroupSettings>;
type Group = NonNullable<GroupSettingsData["group"]>;
type Groups = NonNullable<GroupSettingsData["groups"]>;
type Members = NonNullable<GroupSettingsData["members"]>;
type PendingInvitations = NonNullable<GroupSettingsData["pendingInvitations"]>;
type ManagementAuditLogs = NonNullable<GroupSettingsData["managementAuditLogs"]>;
type InviteManagement = ReturnType<typeof useGroupInviteManagement>;
type RenameManagement = ReturnType<typeof useGroupRenameManagement>;
type RoleManagement = ReturnType<typeof useGroupRoleManagement>;

const MANAGEMENT_AUDIT_LOG_DESCRIPTION =
  "グループ名変更、メンバー解除、招待取り消しなどの管理操作履歴を確認できます。";

/** グループ設定の読み込み状態を表示する。 */
export function GroupSettingsLoadingState() {
  return (
    <Stack aria-label="グループ設定を読み込んでいます" spacing={1.5}>
      <CircularProgress size={20} />
      <Typography color="text.secondary" variant="body2">
        グループ設定を読み込んでいます。
      </Typography>
    </Stack>
  );
}

/** グループ未作成時の案内を表示する。 */
export function GroupSettingsEmptyState() {
  return (
    <Stack spacing={2}>
      <Typography component="h2" variant="h5">
        グループ
      </Typography>
      <Alert severity="info" variant="outlined">
        グループ作成後にメンバー管理を利用できます。
      </Alert>
    </Stack>
  );
}

/** グループ設定操作の失敗を表示する。 */
export function GroupSettingsErrorAlert({ error }: { error: string }) {
  return (
    <Alert severity="error" variant="outlined">
      <Typography variant="body2">{error}</Typography>
      <Typography color="text.secondary" variant="caption">
        内容を確認して、もう一度操作してください。
      </Typography>
    </Alert>
  );
}

/** 現在のグループ概要と管理開閉操作を表示する。 */
export function GroupSettingsSummaryCard({
  group,
  memberCount,
  pendingInvitationCount,
  isManagementOpen,
  onToggleManagement,
}: {
  group: Group;
  memberCount: number;
  pendingInvitationCount: number;
  isManagementOpen: boolean;
  onToggleManagement: () => void;
}) {
  return (
    <Box className="settings-row group-settings-summary">
      <Typography color="text.secondary" variant="body2">
        現在のグループ
      </Typography>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{group.name}</Typography>
        <Typography color="text.secondary" variant="body2">
          {memberCount}人・{formatGroupRoleLabel(group.role)}
          {group.role === "owner" ? `・保留中の招待 ${pendingInvitationCount}件` : ""}
        </Typography>
      </Box>
      <Button
        aria-controls="group-management-content"
        aria-expanded={isManagementOpen}
        onClick={onToggleManagement}
        sx={{ justifySelf: { md: "end" } }}
        variant="outlined"
      >
        {isManagementOpen ? "管理を閉じる" : "管理する"}
      </Button>
    </Box>
  );
}

/** グループ名と表示中グループの確認・切り替えを表示する。 */
export function GroupInfoManagementSection({
  group,
  groups,
  memberCount,
  canSwitchGroups,
  isOwner,
  isSoloGroup,
  rename,
  savingTarget,
}: {
  group: Group;
  groups: Groups;
  memberCount: number;
  canSwitchGroups: boolean;
  isOwner: boolean;
  isSoloGroup: boolean;
  rename: RenameManagement;
  savingTarget: string | null;
}) {
  return (
    <GroupSettingsSection
      description="現在のグループ名と表示中グループを確認・切り替えします。"
      testId="group-info-section"
      title="グループ情報"
    >
      <Stack spacing={1.5}>
        {!isSoloGroup ? (
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
            <Chip
              color={isOwner ? "primary" : "secondary"}
              label={formatGroupRoleLabel(group.role)}
            />
            <Chip label={`${memberCount}人`} variant="outlined" />
          </Stack>
        ) : null}

        {canSwitchGroups || isOwner ? (
          <GroupRenameSection
            activeGroupId={rename.activeGroupId}
            canSwitchGroups={canSwitchGroups}
            currentGroupId={group._id}
            currentGroupName={group.name}
            groupNameDraft={rename.groupNameDraft}
            groups={groups}
            isOwner={isOwner}
            onSwitchGroup={() => void rename.handleSwitchGroup()}
            onUpdateGroupName={() => void rename.handleUpdateGroupName()}
            savingTarget={savingTarget}
            setActiveGroupId={rename.setActiveGroupId}
            setGroupNameDraft={rename.setGroupNameDraft}
          />
        ) : (
          <Typography variant="body1">{group.name}</Typography>
        )}
      </Stack>
    </GroupSettingsSection>
  );
}

/** メンバー一覧とロール変更操作を表示する。 */
export function GroupMemberManagementSection({
  currentUserDisplayName,
  currentUserId,
  isOwner,
  members,
  ownerCount,
  role,
  savingTarget,
}: {
  currentUserDisplayName: string | null;
  currentUserId: string | null | undefined;
  isOwner: boolean;
  members: Members;
  ownerCount: number;
  role: RoleManagement;
  savingTarget: string | null;
}) {
  return (
    <GroupSettingsSection
      description={
        isOwner
          ? "所属メンバーを確認し、ロールを変更します。メンバー解除は危険な操作から行います。"
          : "所属メンバーを確認できます。メンバーの追加・削除はオーナーのみ操作できます。"
      }
      testId="member-management-section"
      title="メンバー管理"
    >
      <GroupMemberList
        currentUserDisplayName={currentUserDisplayName}
        currentUserId={currentUserId}
        isOwner={isOwner}
        members={members}
        onRequestRoleChange={isOwner ? role.handleRequestRoleChange : undefined}
        ownerCount={ownerCount}
        savingTarget={savingTarget}
      />
    </GroupSettingsSection>
  );
}

/** オーナー専用の招待管理と管理操作ログを表示する。 */
export function GroupOwnerManagementSections({
  groupId,
  invite,
  isSoloGroup,
  managementAuditLogs,
  pendingInvitations,
  savingTarget,
}: {
  groupId: string;
  invite: InviteManagement;
  isSoloGroup: boolean;
  managementAuditLogs: ManagementAuditLogs;
  pendingInvitations: PendingInvitations;
  savingTarget: string | null;
}) {
  const [auditLogOpenState, setAuditLogOpenState] = useState<{ groupId: string; open: boolean }>({
    groupId,
    open: false,
  });
  const isAuditLogOpen = auditLogOpenState.groupId === groupId && auditLogOpenState.open;

  return (
    <>
      <Divider />

      <GroupInviteSection
        email={invite.email}
        invitations={pendingInvitations}
        onInviteMember={invite.handleInviteMember}
        onRequestCancel={invite.handleRequestCancelInvitation}
        savingTarget={savingTarget}
        setEmail={invite.setEmail}
      />

      <Divider />

      {!isSoloGroup ? (
        <GroupSettingsSection
          description={MANAGEMENT_AUDIT_LOG_DESCRIPTION}
          testId="management-audit-log-section"
          title="管理操作ログ"
        >
          <GroupManagementAuditLogList logs={managementAuditLogs} />
        </GroupSettingsSection>
      ) : (
        <Box
          aria-labelledby="management-audit-log-section-heading"
          component="section"
          data-testid="management-audit-log-section"
        >
          <Typography
            component="h3"
            id="management-audit-log-section-heading"
            variant="subtitle1"
            sx={{ fontWeight: 700 }}
          >
            <Button
              aria-controls="management-audit-log-content"
              aria-expanded={isAuditLogOpen}
              color="inherit"
              onClick={() => setAuditLogOpenState({ groupId, open: !isAuditLogOpen })}
              sx={{
                font: "inherit",
                fontWeight: 700,
                justifyContent: "flex-start",
                minHeight: { xs: designTokens.size.buttonMinHeightSp, md: "auto" },
                px: 0,
                textAlign: "left",
                ...focusVisibleOutlineSx,
              }}
              type="button"
              variant="text"
            >
              管理操作ログ
            </Button>
          </Typography>
          <Collapse
            id="management-audit-log-content"
            in={isAuditLogOpen}
            key={groupId}
            unmountOnExit
          >
            <Stack spacing={1.5} sx={{ pt: 0.5 }}>
              <Typography sx={{ color: "text.secondary" }} variant="body2">
                {MANAGEMENT_AUDIT_LOG_DESCRIPTION}
              </Typography>
              <GroupManagementAuditLogList logs={managementAuditLogs} />
            </Stack>
          </Collapse>
        </Box>
      )}
    </>
  );
}

/** グループ管理の各セクションを権限に応じて組み立てる。 */
export function GroupManagementSections({
  canSwitchGroups,
  currentUserDisplayName,
  currentUserId,
  group,
  groups,
  invite,
  isOwner,
  managementAuditLogs,
  members,
  ownerCount,
  pendingInvitations,
  rename,
  role,
  savingTarget,
}: {
  canSwitchGroups: boolean;
  currentUserDisplayName: string | null;
  currentUserId: string | null | undefined;
  group: Group;
  groups: Groups;
  invite: InviteManagement;
  isOwner: boolean;
  managementAuditLogs: ManagementAuditLogs;
  members: Members;
  ownerCount: number;
  pendingInvitations: PendingInvitations;
  rename: RenameManagement;
  role: RoleManagement;
  savingTarget: string | null;
}) {
  const isSoloGroup = members.length <= 1 && pendingInvitations.length === 0;

  return (
    <Stack spacing={3}>
      <GroupInfoManagementSection
        group={group}
        groups={groups}
        memberCount={members.length}
        canSwitchGroups={canSwitchGroups}
        isOwner={isOwner}
        isSoloGroup={isSoloGroup}
        rename={rename}
        savingTarget={savingTarget}
      />

      <Divider />

      <GroupMemberManagementSection
        currentUserDisplayName={currentUserDisplayName}
        currentUserId={currentUserId}
        isOwner={isOwner}
        members={members}
        ownerCount={ownerCount}
        role={role}
        savingTarget={savingTarget}
      />

      {!isOwner ? (
        <Alert severity="info" variant="outlined">
          招待と削除はオーナーのみ操作できます。
        </Alert>
      ) : null}

      {isOwner ? (
        <GroupOwnerManagementSections
          groupId={group._id}
          invite={invite}
          isSoloGroup={isSoloGroup}
          managementAuditLogs={managementAuditLogs}
          pendingInvitations={pendingInvitations}
          savingTarget={savingTarget}
        />
      ) : null}
    </Stack>
  );
}

/** グループ設定操作の成功通知を表示する。 */
export function GroupSettingsSuccessSnackbar({
  snackbar,
  onClose,
}: {
  snackbar: string;
  onClose: () => void;
}) {
  return (
    <Snackbar
      anchorOrigin={{ horizontal: "center", vertical: "bottom" }}
      autoHideDuration={3000}
      onClose={onClose}
      open={snackbar !== ""}
    >
      <Alert onClose={onClose} severity="success" variant="outlined">
        {snackbar}
      </Alert>
    </Snackbar>
  );
}
