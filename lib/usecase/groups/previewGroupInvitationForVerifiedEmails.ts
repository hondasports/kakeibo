import type {
  GroupInvitationPreview,
  InvitationRecipient,
} from "../../domain/groups/groupInvitation";
import { ConvexError } from "convex/values";
import { isGroupDeleted } from "../../domain/groups/lifecycle";
import { invitationEmailsMatchAny } from "../../domain/groups/email";
import type {
  GroupInvitationReadRepository,
  GroupInvitationRepository,
} from "../../domain/groups/groupInvitationRepository";
import {
  GROUP_INVITATION_EXPIRED_ERROR,
  isGroupInvitationExpired,
} from "../../domain/groups/groupInvitation";
import type { GroupReadRepository } from "../../domain/groups/groupRepository";
import type { GroupMembershipReadRepository } from "../../domain/groups/groupMembershipRepository";
import type { GroupInvitationCleanupService } from "../../domain/groups/groupServices";
import type { UserDirectoryRead } from "../../domain/groups/userDirectory";
import { GROUP_ADMIN_ERROR_MESSAGES } from "./groupAdminErrors";

type InvitationReadDeps = {
  invitations: GroupInvitationReadRepository & Pick<GroupInvitationRepository, "patch">;
  groups: GroupReadRepository;
};

export async function requireGroupInvitationForVerifiedEmails(
  deps: InvitationReadDeps,
  args: InvitationRecipient,
) {
  const invite = await deps.invitations.findByToken(args.token);
  if (invite === null || invite.deliveryPending === true) {
    throw new ConvexError("招待が見つかりません");
  }
  // 期限切れは遅延的に expired へ進める。pending のまま期限を過ぎた招待だけを書き換え、
  // 受諾・preview のどちらの判定でも状態が進むようにする（preview も mutation で呼ぶこと）。
  if (invite.status === "expired") {
    throw new ConvexError(GROUP_INVITATION_EXPIRED_ERROR);
  }
  if (invite.status !== "pending") {
    throw new ConvexError("招待が見つかりません");
  }
  const now = Date.now();
  if (isGroupInvitationExpired(invite, now)) {
    await deps.invitations.patch(invite.id, { status: "expired", updatedAt: now });
    throw new ConvexError(GROUP_INVITATION_EXPIRED_ERROR);
  }
  if (!invitationEmailsMatchAny(args.acceptedEmails, invite.email)) {
    throw new ConvexError("招待先メールアドレスと一致しません");
  }
  const group = await deps.groups.get(invite.groupId);
  if (group === null || isGroupDeleted(group)) {
    throw new ConvexError(GROUP_ADMIN_ERROR_MESSAGES.GROUP_DELETING);
  }
  return { invite, group };
}

export async function previewGroupInvitationForVerifiedEmails(
  deps: InvitationReadDeps & {
    invitationEligibility: Pick<GroupInvitationCleanupService, "assertIssuedAfterLastRemoval">;
    users: UserDirectoryRead;
    memberships: GroupMembershipReadRepository;
  },
  args: InvitationRecipient,
): Promise<GroupInvitationPreview> {
  const { invite, group } = await requireGroupInvitationForVerifiedEmails(deps, args);
  await deps.invitationEligibility.assertIssuedAfterLastRemoval(invite.id, args.acceptedUserId);
  const user = await deps.users.findByUserId(args.acceptedUserId);
  const activeGroupId = user?.activeGroupId ?? null;
  const activeMembership = activeGroupId
    ? await deps.memberships.findByGroupAndUser(activeGroupId, args.acceptedUserId)
    : null;
  const activeGroup = activeMembership ? await deps.groups.get(activeMembership.groupId) : null;
  const inviter = await deps.users.findByUserId(invite.invitedByUserId);
  return {
    groupId: invite.groupId,
    groupName: group.name,
    activeGroupId,
    activeGroupName: activeGroup?.name ?? null,
    isExistingMember:
      (await deps.memberships.findByGroupAndUser(invite.groupId, args.acceptedUserId)) !== null,
    invitedByName: inviter?.displayName ?? null,
    recipientEmail: invite.email,
  };
}
