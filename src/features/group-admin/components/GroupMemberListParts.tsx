import {
  Avatar,
  Box,
  Chip,
  CircularProgress,
  IconButton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import MenuItem from "@mui/material/MenuItem";
import DeleteIcon from "@mui/icons-material/Delete";
import { formatGroupRoleLabel, type GroupRole } from "../../../../lib/domain/groups/role";
import { getMemberInitial, type GroupMemberListItem } from "../utils/groupMemberDisplay";
import type { GroupMemberListProps } from "./GroupMemberList";

/** メンバー未作成時の案内を表示する。 */
export function GroupMemberListEmptyState() {
  return (
    <Box
      data-testid="group-member-list-empty"
      sx={{ p: 1.5, border: "1px dashed", borderColor: "divider", borderRadius: 1 }}
    >
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        まだメンバーがいません。オーナーは招待管理からメンバーを追加できます。
      </Typography>
    </Box>
  );
}

/** メンバーの表示名と補足情報を表示する。 */
function GroupMemberIdentity({
  isCurrentUser,
  primaryLabel,
  secondaryLabel,
}: {
  isCurrentUser: boolean;
  primaryLabel: string;
  secondaryLabel: string;
}) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", minWidth: 0 }}>
      <Avatar sx={{ bgcolor: "primary.light", color: "primary.dark" }}>
        {getMemberInitial(primaryLabel)}
      </Avatar>
      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{primaryLabel}</Typography>
          {isCurrentUser ? <Chip label="あなた" size="small" variant="outlined" /> : null}
        </Stack>
        <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
          {secondaryLabel}
        </Typography>
      </Box>
    </Stack>
  );
}

function RoleSelect({
  disabled,
  member,
  onChange,
  primaryLabel,
}: {
  disabled: boolean;
  member: GroupMemberListItem;
  onChange?: (newRole: GroupRole) => void;
  primaryLabel: string;
}) {
  return (
    <TextField
      aria-label={`${primaryLabel}のロール`}
      data-testid={`group-member-role-select-${member.userId}`}
      disabled={disabled}
      onChange={(event) => {
        const newRole = event.target.value as GroupRole;
        if (onChange && newRole !== member.role) onChange(newRole);
      }}
      select
      size="small"
      sx={{ minWidth: 120 }}
      value={member.role}
    >
      <MenuItem value="owner">{formatGroupRoleLabel("owner")}</MenuItem>
      <MenuItem value="member">{formatGroupRoleLabel("member")}</MenuItem>
    </TextField>
  );
}

/** メンバーのロール表示または変更操作を表示する。 */
export function GroupMemberRoleControl({
  canChangeRole,
  isCurrentUser,
  isOwner,
  member,
  onRequestRoleChange,
  primaryLabel,
  savingTarget,
}: {
  canChangeRole: boolean;
  isCurrentUser: boolean;
  isOwner: boolean;
  member: GroupMemberListItem;
  onRequestRoleChange?: GroupMemberListProps["onRequestRoleChange"];
  primaryLabel: string;
  savingTarget: string | null;
}) {
  if (!isOwner || !onRequestRoleChange) {
    return (
      <Chip
        color={member.role === "owner" ? "primary" : "secondary"}
        label={formatGroupRoleLabel(member.role)}
        size="small"
        variant={member.role === "owner" ? "filled" : "outlined"}
      />
    );
  }
  if (canChangeRole) {
    return (
      <RoleSelect
        disabled={savingTarget !== null}
        member={member}
        onChange={(newRole) => onRequestRoleChange(member, newRole, primaryLabel)}
        primaryLabel={primaryLabel}
      />
    );
  }
  return (
    <Tooltip
      title={
        isCurrentUser ? "自分のロールはここでは変更できません" : "最後のオーナーは変更できません"
      }
    >
      <span>
        <RoleSelect disabled member={member} primaryLabel={primaryLabel} />
      </span>
    </Tooltip>
  );
}

/** メンバー解除操作と処理中状態を表示する。 */
export function GroupMemberRemoveButton({
  canRemove,
  member,
  onRequestRemove,
  primaryLabel,
  savingTarget,
}: {
  canRemove: boolean;
  member: GroupMemberListItem;
  onRequestRemove: NonNullable<GroupMemberListProps["onRequestRemove"]>;
  primaryLabel: string;
  savingTarget: string | null;
}) {
  return (
    <Tooltip title={canRemove ? "グループから外す" : "外せません"}>
      <span>
        <IconButton
          aria-label={`${primaryLabel}をグループから外す`}
          color="error"
          disabled={!canRemove || savingTarget !== null}
          onClick={() => onRequestRemove(member, primaryLabel)}
          size="small"
        >
          {savingTarget === member.userId ? (
            <CircularProgress size={18} />
          ) : (
            <DeleteIcon fontSize="small" />
          )}
        </IconButton>
      </span>
    </Tooltip>
  );
}

/** メンバー1件の identity と操作を表示する。 */
export function GroupMemberRow({
  canChangeRole,
  isCurrentUser,
  isOwner,
  member,
  onRequestRemove,
  onRequestRoleChange,
  primaryLabel,
  secondaryLabel,
  savingTarget,
}: {
  canChangeRole: boolean;
  isCurrentUser: boolean;
  isOwner: boolean;
  member: GroupMemberListItem;
  onRequestRemove?: GroupMemberListProps["onRequestRemove"];
  onRequestRoleChange?: GroupMemberListProps["onRequestRoleChange"];
  primaryLabel: string;
  secondaryLabel: string;
  savingTarget: string | null;
}) {
  return (
    <Box className="group-member-row" component="li">
      <GroupMemberIdentity
        isCurrentUser={isCurrentUser}
        primaryLabel={primaryLabel}
        secondaryLabel={secondaryLabel}
      />
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <GroupMemberRoleControl
          canChangeRole={canChangeRole}
          isCurrentUser={isCurrentUser}
          isOwner={isOwner}
          member={member}
          onRequestRoleChange={onRequestRoleChange}
          primaryLabel={primaryLabel}
          savingTarget={savingTarget}
        />
        {isOwner && onRequestRemove ? (
          <GroupMemberRemoveButton
            canRemove={isOwner && member.role !== "owner"}
            member={member}
            onRequestRemove={onRequestRemove}
            primaryLabel={primaryLabel}
            savingTarget={savingTarget}
          />
        ) : null}
      </Stack>
    </Box>
  );
}
