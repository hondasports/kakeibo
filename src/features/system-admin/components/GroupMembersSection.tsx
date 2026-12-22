import type { GroupDetail, GroupDetailMember } from "../hooks/useSystemAdminGroupDetail";
import type { SystemAdminRoleOperationKind } from "../lib/roleOperationKind";
import type { GroupRole } from "../../../../lib/domain/groups/role";
import {
  SystemAdminEmptyState,
  SystemAdminLedgerList,
  SystemAdminSection,
} from "../pages/SystemAdminPageFrame";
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
  roleOperation: SystemAdminRoleOperationKind | null;
  roleSource: GroupDetailMember | null;
  onRequestRemove: (member: GroupDetailMember) => void;
  onRequestRoleChange: (
    member: GroupDetailMember,
    operation: SystemAdminRoleOperationKind,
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
        <SystemAdminEmptyState message="所属メンバーはいません。" />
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
