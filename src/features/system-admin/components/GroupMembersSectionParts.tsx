import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { Link } from "react-router-dom";
import { DETAIL_LIST_LIMIT } from "../../../../lib/domain/systemAdmin/searchQuery";
import { displayLabel, groupRoleLabels } from "../lib/displayLabels";
import { SystemAdminLedgerRow, SystemAdminLedgerRowHeading } from "../pages/SystemAdminPageFrame";
import type { GroupDetail, GroupDetailMember } from "../hooks/useSystemAdminGroupDetail";
import type { GroupMembersSectionProps } from "./GroupMembersSection";
import { resolveMemberEmailDetail, resolveMemberLabel } from "../lib/memberLabel";

type Props = GroupMembersSectionProps;

/** ユーザー詳細へのリンクを表示する。 */
function GroupMemberUserDetailLink({ member }: { member: GroupDetailMember }) {
  if (!member.userDocumentId) return null;
  return (
    <Button
      component={Link}
      size="small"
      to={`/admin/users/${member.userDocumentId}`}
      variant="text"
    >
      ユーザー詳細
    </Button>
  );
}

/** メンバー解除操作を表示する。 */
function GroupMemberRemoveAction({
  member,
  stale,
  onRequestRemove,
}: {
  member: GroupDetailMember;
} & Pick<Props, "stale" | "onRequestRemove">) {
  return (
    <Button
      disabled={stale || member.role === "owner" || !member.userDocumentId}
      onClick={() => onRequestRemove(member)}
      size="small"
      title={
        member.role === "owner"
          ? "ownerはmemberへ変更してから解除できます（ownerが0人になる操作はできません）"
          : undefined
      }
      variant="outlined"
    >
      グループから外す
    </Button>
  );
}

type GroupMemberRoleChangeActionProps = { member: GroupDetailMember } & Pick<
  Props,
  "ownerless" | "stale" | "onRequestRoleChange"
>;

/** memberをownerへ昇格する操作を表示する。 */
function GroupMemberPromoteAction({
  member,
  ownerless,
  stale,
  onRequestRoleChange,
}: GroupMemberRoleChangeActionProps) {
  if (member.role !== "member" || !member.userDocumentId || ownerless) return null;
  return (
    <Button
      disabled={stale}
      onClick={() => onRequestRoleChange(member, "role_change", "owner")}
      size="small"
      variant="outlined"
    >
      ownerへ昇格
    </Button>
  );
}

/** ownerをmemberへ変更する操作を表示する。 */
function GroupMemberDemoteAction({
  member,
  ownerCount,
  stale,
  onRequestRoleChange,
}: {
  member: GroupDetailMember;
} & Pick<Props, "ownerCount" | "stale" | "onRequestRoleChange">) {
  if (member.role !== "owner" || ownerCount <= 1 || !member.userDocumentId) return null;
  return (
    <Button
      disabled={stale}
      onClick={() => onRequestRoleChange(member, "role_change", "member")}
      size="small"
      variant="outlined"
    >
      memberへ変更
    </Button>
  );
}

/** owner付替え先を選ぶ操作を表示する。 */
function GroupMemberTransferTargetAction({
  member,
  ownerless,
  stale,
  onRequestRoleChange,
}: GroupMemberRoleChangeActionProps) {
  if (member.role !== "member" || !member.userDocumentId || ownerless) return null;
  return (
    <Button
      disabled={stale}
      onClick={() => onRequestRoleChange(member, "owner_transfer")}
      size="small"
      variant="outlined"
    >
      owner付替え先にする
    </Button>
  );
}

/** owner付替え元を選ぶ操作を表示する。 */
function GroupMemberTransferSourceAction({
  member,
  roleOperation,
  roleTarget,
  stale,
  onSelectRoleSource,
}: {
  member: GroupDetailMember;
} & Pick<Props, "roleOperation" | "roleTarget" | "stale" | "onSelectRoleSource">) {
  if (
    member.role !== "owner" ||
    roleTarget === null ||
    roleOperation !== "owner_transfer" ||
    !member.userDocumentId
  ) {
    return null;
  }
  return (
    <Button
      disabled={stale}
      onClick={() => onSelectRoleSource(member)}
      size="small"
      variant="outlined"
    >
      このownerを付替え元に選択
    </Button>
  );
}

type GroupMemberActionsProps = { member: GroupDetailMember } & Pick<
  Props,
  | "ownerCount"
  | "ownerless"
  | "roleOperation"
  | "roleTarget"
  | "stale"
  | "onRequestRemove"
  | "onRequestRoleChange"
  | "onSelectRoleSource"
>;

/** メンバー1件のロール・解除・付替え操作を表示する。 */
function GroupMemberActionButtons({
  member,
  ownerCount,
  ownerless,
  roleOperation,
  roleTarget,
  stale,
  onRequestRemove,
  onRequestRoleChange,
  onSelectRoleSource,
}: GroupMemberActionsProps) {
  return (
    <>
      <GroupMemberUserDetailLink member={member} />
      <GroupMemberRemoveAction member={member} stale={stale} onRequestRemove={onRequestRemove} />
      <GroupMemberPromoteAction
        member={member}
        ownerless={ownerless}
        stale={stale}
        onRequestRoleChange={onRequestRoleChange}
      />
      <GroupMemberDemoteAction
        member={member}
        ownerCount={ownerCount}
        stale={stale}
        onRequestRoleChange={onRequestRoleChange}
      />
      <GroupMemberTransferTargetAction
        member={member}
        ownerless={ownerless}
        stale={stale}
        onRequestRoleChange={onRequestRoleChange}
      />
      <GroupMemberTransferSourceAction
        member={member}
        roleOperation={roleOperation}
        roleTarget={roleTarget}
        stale={stale}
        onSelectRoleSource={onSelectRoleSource}
      />
    </>
  );
}

/** グループメンバー1件の表示と操作を並べる。 */
export function SystemAdminGroupMemberListItem({ member, ...props }: GroupMemberActionsProps) {
  return (
    <SystemAdminLedgerRow>
      <SystemAdminLedgerRowHeading>
        <Box component="span" sx={{ overflowWrap: "anywhere" }}>
          {resolveMemberLabel(member)}
        </Box>
      </SystemAdminLedgerRowHeading>
      <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
        {[resolveMemberEmailDetail(member), displayLabel(groupRoleLabels, member.role)]
          .filter((part) => part !== null)
          .join(" / ")}
      </Typography>
      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mt: 0.5 }}>
        <GroupMemberActionButtons member={member} {...props} />
      </Stack>
      {member.role === "owner" ? (
        <Box sx={{ mt: 0.5 }}>
          <Typography sx={{ color: "text.secondary" }} variant="caption">
            ownerの解除・付替えは、ownerが0人にならない条件でのみこの画面から行えます。
          </Typography>
        </Box>
      ) : null}
    </SystemAdminLedgerRow>
  );
}

/** メンバー一覧の表示上限を通知する。 */
export function GroupMembersTruncatedAlert({ detail }: { detail: GroupDetail }) {
  if (!detail.membersTruncated) return null;
  return (
    <Alert severity="warning">
      メンバーは上限{DETAIL_LIST_LIMIT}件まで表示しています（{detail.members.length}件を表示）。
    </Alert>
  );
}

/** owner付替え元の選択待ち状態を表示する。 */
export function OwnerTransferSourceSelectionAlert({
  roleOperation,
  roleSource,
  roleTarget,
  stale,
  onCancelRoleOperation,
}: Pick<Props, "roleOperation" | "roleSource" | "roleTarget" | "stale" | "onCancelRoleOperation">) {
  if (roleOperation !== "owner_transfer" || !roleTarget || roleSource) return null;
  return (
    <Alert
      severity="info"
      sx={{ mt: 1 }}
      action={
        <Button color="inherit" disabled={stale} onClick={onCancelRoleOperation} size="small">
          取消
        </Button>
      }
    >
      owner付替え先に「{resolveMemberLabel(roleTarget)}
      」を選択しました。付替え元にするownerを選択してください。
    </Alert>
  );
}
