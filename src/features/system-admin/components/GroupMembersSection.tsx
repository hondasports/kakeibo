import { Typography } from "@mui/material";
import type { GroupDetail, GroupDetailMember } from "../hooks/useSystemAdminGroupDetail";
import type { GroupRole } from "../../../../lib/domain/groups/role";
import { SystemAdminLedgerList, SystemAdminSection } from "../pages/SystemAdminPageFrame";
import {
  GroupMembersTruncatedAlert,
  OwnerTransferSourceSelectionAlert,
  SystemAdminGroupMemberListItem,
} from "./GroupMembersSectionParts";

export type GroupMembersSectionProps = {
  detail: GroupDetail;
  stale: boolean;
  ownerless: boolean;
  ownerCount: number;
  roleTarget: GroupDetailMember | null;
  roleOperation: "role_change" | "owner_transfer" | null;
  roleSource: GroupDetailMember | null;
  onRequestRemove: (member: GroupDetailMember) => void;
  onRequestRoleChange: (
    member: GroupDetailMember,
    operation: "role_change" | "owner_transfer",
    newRole?: GroupRole,
  ) => void;
  onSelectRoleSource: (member: GroupDetailMember) => void;
  onCancelRoleOperation: () => void;
};

/** グループ所属メンバーと権限操作を表示する。 */
export function GroupMembersSection(props: GroupMembersSectionProps) {
  const {
    detail,
    stale,
    ownerless,
    ownerCount,
    roleTarget,
    roleOperation,
    roleSource,
    onRequestRemove,
    onRequestRoleChange,
    onSelectRoleSource,
    onCancelRoleOperation,
  } = props;
  return (
    <SystemAdminSection title="所属メンバー">
      {detail.members.length ? (
        <SystemAdminLedgerList label="所属メンバー一覧">
          {detail.members.map((member) => (
            <SystemAdminGroupMemberListItem
              key={member.userId}
              member={member}
              ownerCount={ownerCount}
              ownerless={ownerless}
              roleOperation={roleOperation}
              roleTarget={roleTarget}
              stale={stale}
              onRequestRemove={onRequestRemove}
              onRequestRoleChange={onRequestRoleChange}
              onSelectRoleSource={onSelectRoleSource}
            />
          ))}
        </SystemAdminLedgerList>
      ) : (
        <Typography color="text.secondary">所属メンバーはいません。</Typography>
      )}
      <GroupMembersTruncatedAlert detail={detail} />
      <OwnerTransferSourceSelectionAlert
        roleOperation={roleOperation}
        roleSource={roleSource}
        roleTarget={roleTarget}
        stale={stale}
        onCancelRoleOperation={onCancelRoleOperation}
      />
    </SystemAdminSection>
  );
}
