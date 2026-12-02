import { Box } from "@mui/material";
import type { GroupRole } from "../../../../lib/domain/groups/role";
import {
  getMemberPrimaryLabel,
  getMemberSecondaryLabel,
  isCurrentUserMember,
  type GroupMemberListItem,
} from "../utils/groupMemberDisplay";
import { GroupMemberListEmptyState, GroupMemberRow } from "./GroupMemberListParts";

export type GroupMemberListProps = {
  members: GroupMemberListItem[];
  isOwner: boolean;
  currentUserId: string | null | undefined;
  currentUserDisplayName: string | null;
  ownerCount: number;
  savingTarget: string | null;
  onRequestRemove?: (member: GroupMemberListItem, displayLabel: string) => void;
  onRequestRoleChange?: (
    member: GroupMemberListItem,
    newRole: GroupRole,
    displayLabel: string,
  ) => void;
};

/** グループメンバー一覧を表示する。 */
export function GroupMemberList({
  members,
  isOwner,
  currentUserId,
  currentUserDisplayName,
  ownerCount,
  savingTarget,
  onRequestRemove,
  onRequestRoleChange,
}: GroupMemberListProps) {
  if (members.length === 0) return <GroupMemberListEmptyState />;

  return (
    <Box component="ul" className="group-member-list" data-testid="group-member-list">
      {members.map((member) => {
        const isCurrentUser = isCurrentUserMember(member.userId, currentUserId);
        const primaryLabel = getMemberPrimaryLabel(
          member,
          isCurrentUser ? currentUserDisplayName : null,
        );
        const canChangeRole =
          isOwner &&
          !isCurrentUser &&
          onRequestRoleChange !== undefined &&
          !(member.role === "owner" && ownerCount <= 1);
        return (
          <GroupMemberRow
            canChangeRole={canChangeRole}
            isCurrentUser={isCurrentUser}
            isOwner={isOwner}
            key={member.userId}
            member={member}
            onRequestRemove={onRequestRemove}
            onRequestRoleChange={onRequestRoleChange}
            primaryLabel={primaryLabel}
            secondaryLabel={getMemberSecondaryLabel(member, primaryLabel)}
            savingTarget={savingTarget}
          />
        );
      })}
    </Box>
  );
}
