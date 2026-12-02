import { useState } from "react";
import type { GroupRole } from "../../../../lib/domain/groups/role";
import { useSystemAdminGroupDetailData } from "./useSystemAdminGroupDetailData";
import { useSystemAdminInvitationRevoke } from "./useSystemAdminInvitationRevoke";
import { useSystemAdminMemberRemoval } from "./useSystemAdminMemberRemoval";
import { useSystemAdminOwnerlessRecovery } from "./useSystemAdminOwnerlessRecovery";
import { useSystemAdminRoleOperations } from "./useSystemAdminRoleOperations";

export type GroupDetail = {
  name: string;
  id: string;
  status: string;
  environment: string;
  members: {
    userDocumentId: string | null;
    userId: string;
    displayName: string | null;
    email: string | null;
    role: GroupRole;
  }[];
  invitations: { id: string; email: string; status: string; createdAt: number }[];
  membersTruncated?: boolean;
  invitationsTruncated?: boolean;
};

export type GroupDetailMember = GroupDetail["members"][number];
export type GroupDetailInvitation = GroupDetail["invitations"][number];

/** システム管理のグループ詳細表示と各管理操作を束ねる。 */
export function useSystemAdminGroupDetail(groupId: string | undefined) {
  const { detail, error, load } = useSystemAdminGroupDetailData(groupId);
  const [success, setSuccess] = useState("");
  const memberRemoval = useSystemAdminMemberRemoval({ groupId, detail, load, setSuccess });
  const roleOperations = useSystemAdminRoleOperations({ groupId, load, setSuccess });
  const invitationRevoke = useSystemAdminInvitationRevoke({ groupId, load, setSuccess });
  const ownerlessRecovery = useSystemAdminOwnerlessRecovery({ groupId, load, setSuccess });

  return {
    detail,
    error,
    load,
    success,
    setSuccess,
    ...memberRemoval,
    ...roleOperations,
    ...invitationRevoke,
    ...ownerlessRecovery,
  };
}
