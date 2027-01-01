import { useId } from "react";
import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { GroupInvitationsSection } from "../components/GroupInvitationsSection";
import { GroupMembersSection } from "../components/GroupMembersSection";
import { GroupOwnerlessRecoveryDialog } from "../components/GroupOwnerlessRecoveryDialog";
import { SystemAdminInvitationRevokeDialog } from "../components/SystemAdminInvitationRevokeDialog";
import { SystemAdminMembershipChangeDialog } from "../components/SystemAdminMembershipChangeDialog";
import { useSystemAdminGroupDetail } from "../hooks/useSystemAdminGroupDetail";
import { displayLabel, groupStatusLabels } from "../lib/displayLabels";
import { SystemAdminBackLink, SystemAdminPageFrame } from "./SystemAdminPageFrame";
import { resolveMemberLabel } from "../lib/memberLabel";

type GroupDetailState = ReturnType<typeof useSystemAdminGroupDetail>;
type GroupDetail = NonNullable<GroupDetailState["detail"]>;

/** 成功・停止状態・owner不在の警告を表示する。 */
function GroupDetailStatusAlerts({
  detail,
  ownerless,
  stale,
  state,
}: {
  detail: GroupDetail;
  ownerless: boolean;
  stale: boolean;
  state: GroupDetailState;
}) {
  return (
    <>
      {state.success ? (
        <Alert onClose={() => state.setSuccess("")} severity="success">
          {state.success}
        </Alert>
      ) : null}
      {stale ? (
        <Alert severity="warning">
          このグループは状態が「{displayLabel(groupStatusLabels, detail.status)}
          」のため変更できません。
        </Alert>
      ) : null}
      {ownerless ? (
        <Alert severity="error">
          ownerが0人です。通常のrole変更と分離した緊急復旧を実行してください。
          <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: "wrap" }}>
            {detail.members
              .filter((member) => member.role === "member" && member.userDocumentId)
              .map((member) => (
                <Button
                  key={member.userId}
                  onClick={() => state.requestRecovery(member)}
                  size="small"
                  variant="contained"
                >
                  {resolveMemberLabel(member)}をownerへ
                </Button>
              ))}
          </Stack>
        </Alert>
      ) : null}
    </>
  );
}

/** グループ基本情報を表示する。 */
function GroupDetailSummaryCard({ detail }: { detail: GroupDetail }) {
  const headingId = useId();
  return (
    <Box component="section" aria-labelledby={headingId}>
      <Typography component="h3" id={headingId} variant="h5">
        {detail.name}
      </Typography>
      <Box sx={{ mt: 1 }}>
        <Typography sx={{ overflowWrap: "anywhere" }}>groupId: {detail.id}</Typography>
        <Typography>状態: {displayLabel(groupStatusLabels, detail.status)}</Typography>
      </Box>
    </Box>
  );
}

/** グループ詳細の各種確認ダイアログを表示する。 */
function GroupDetailDialogs({ detail, state }: { detail: GroupDetail; state: GroupDetailState }) {
  const sourceGroup = { id: detail.id, name: detail.name };
  const removeTarget = state.dialogMember
    ? {
        id: state.dialogMember.userDocumentId ?? "",
        displayName: resolveMemberLabel(state.dialogMember),
        email: state.dialogMember.email,
        activeGroupId: null,
      }
    : null;
  const roleDialogTarget = state.roleTarget
    ? {
        id: state.roleTarget.userDocumentId ?? "",
        displayName: resolveMemberLabel(state.roleTarget),
        email: state.roleTarget.email,
        activeGroupId: null,
      }
    : null;
  const roleSourceUser = state.roleSource
    ? {
        id: state.roleSource.userDocumentId ?? "",
        displayName: resolveMemberLabel(state.roleSource),
        email: state.roleSource.email,
      }
    : undefined;

  return (
    <>
      <SystemAdminInvitationRevokeDialog
        confirming={state.invitationSaving}
        environment={detail.environment}
        error={state.invitationError}
        group={sourceGroup}
        invitation={state.invitationTarget}
        onCancel={state.cancelRevokeInvitation}
        onConfirm={(reason) => void state.executeRevokeInvitation(reason)}
        open={state.invitationTarget !== null}
      />
      <SystemAdminMembershipChangeDialog
        confirming={state.confirming}
        environment={detail.environment}
        error={state.operationError}
        onCancel={state.cancelRemove}
        onConfirm={(reason) => void state.executeRemove(reason)}
        open={state.dialogMember !== null}
        operation="remove"
        sourceGroup={sourceGroup}
        target={removeTarget}
      />
      <SystemAdminMembershipChangeDialog
        confirming={state.roleSaving}
        currentRole={state.roleTarget?.role}
        environment={detail.environment}
        error={state.roleError}
        newRole={state.roleNewRole}
        onCancel={state.cancelRoleOperation}
        onConfirm={(reason) => void state.executeRoleOperation(reason)}
        open={
          state.roleTarget !== null &&
          state.roleOperation !== null &&
          (state.roleOperation !== "owner_transfer" || state.roleSource !== null)
        }
        operation={state.roleOperation ?? "role_change"}
        sourceGroup={sourceGroup}
        sourceUser={roleSourceUser}
        target={roleDialogTarget}
      />
      <GroupOwnerlessRecoveryDialog
        environment={detail.environment}
        error={state.recoveryError}
        group={sourceGroup}
        onCancel={state.cancelRecovery}
        onConfirm={state.executeRecovery}
        onReasonChange={state.setRecoveryReason}
        open={state.recoveryTarget !== null}
        reason={state.recoveryReason}
        recovering={state.recovering}
        target={state.recoveryTarget}
      />
    </>
  );
}

/** 取得済みグループ詳細の内容と操作を組み立てる。 */
export function SystemAdminGroupDetailContent({
  detail,
  state,
}: {
  detail: GroupDetail;
  state: GroupDetailState;
}) {
  const stale = detail.status !== "active";
  const ownerless =
    !stale &&
    !detail.membersTruncated &&
    detail.members.length > 0 &&
    !detail.members.some((member) => member.role === "owner");
  const ownerCount = detail.members.filter((member) => member.role === "owner").length;

  return (
    <SystemAdminPageFrame title="グループ詳細">
      <SystemAdminBackLink to="/admin/groups">グループ検索へ戻る</SystemAdminBackLink>
      <GroupDetailStatusAlerts detail={detail} ownerless={ownerless} stale={stale} state={state} />
      <GroupDetailSummaryCard detail={detail} />
      <GroupMembersSection
        detail={detail}
        ownerCount={ownerCount}
        ownerless={ownerless}
        roleOperation={state.roleOperation}
        roleSource={state.roleSource}
        roleTarget={state.roleTarget}
        stale={stale}
        onCancelRoleOperation={state.cancelRoleOperation}
        onRequestRemove={state.requestRemove}
        onRequestRoleChange={state.requestRoleChange}
        onSelectRoleSource={state.selectRoleSource}
      />
      <GroupInvitationsSection
        invitations={detail.invitations}
        invitationsTruncated={detail.invitationsTruncated}
        stale={stale}
        onRequestRevoke={state.requestRevokeInvitation}
      />
      <Alert severity="info" variant="outlined">
        この画面では所属またはpending招待だけを変更します。家計データ、招待トークン、Clerkユーザーは変更しません。
      </Alert>
      <GroupDetailDialogs detail={detail} state={state} />
    </SystemAdminPageFrame>
  );
}
