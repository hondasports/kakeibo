/**
 * 検証済みメール群による招待承認ユースケース（internalMutation）。
 * トークン・グループ状態・メール一致を検証し、メンバーシップ作成・
 * activeGroupId 設定・招待 accepted 化・stale 掃除まで一貫して行う。
 */
import type {
  InvitationAcceptanceConsent,
  InvitationRecipient,
} from "../../domain/groups/groupInvitation";
import { ConvexError } from "convex/values";
import { requireGroupInvitationForVerifiedEmails } from "./previewGroupInvitationForVerifiedEmails";
import type { GroupMutationDeps } from "./deps";

export async function acceptGroupInvitationForVerifiedEmails(
  deps: Pick<
    GroupMutationDeps,
    "invitations" | "groups" | "accountDeletion" | "memberships" | "users" | "invitationCleanup"
  >,
  args: InvitationRecipient & InvitationAcceptanceConsent,
): Promise<string> {
  const { invite } = await requireGroupInvitationForVerifiedEmails(deps, args);
  await deps.invitationCleanup.assertIssuedAfterLastRemoval(invite.id, args.acceptedUserId);
  await deps.accountDeletion.assertNotInProgress(args.acceptedUserId);
  const user = await deps.users.findByUserId(args.acceptedUserId);
  assertActiveGroupSwitchConsented(user, args, invite.groupId);

  const now = Date.now();
  await ensureMembershipCreated(deps, invite.groupId, args.acceptedUserId, now);
  if (user !== null) {
    await deps.users.setActiveGroup(user.docId, invite.groupId, now);
  }
  await markInvitationAccepted(deps, invite, args.acceptedUserId, now);

  return invite.groupId;
}

type AcceptedUser = Awaited<ReturnType<GroupMutationDeps["users"]["findByUserId"]>>;

/** 表示中グループと招待の同意条件を検証し、ずれていればConvexErrorを投げる。 */
function assertActiveGroupSwitchConsented(
  user: AcceptedUser,
  args: InvitationRecipient & InvitationAcceptanceConsent,
  inviteGroupId: string,
): void {
  if (
    args.expectedActiveGroupId !== undefined &&
    user?.activeGroupId !== args.expectedActiveGroupId
  ) {
    throw new ConvexError("表示するグループが変わりました。招待内容を再確認してください");
  }
  if (user?.activeGroupId && user.activeGroupId !== inviteGroupId) {
    if (!args.switchActiveGroup || args.expectedActiveGroupId !== user.activeGroupId) {
      throw new ConvexError("表示するグループの切り替えを確認してください");
    }
  }
}

type AcceptDeps = Pick<
  GroupMutationDeps,
  "invitations" | "groups" | "accountDeletion" | "memberships" | "users" | "invitationCleanup"
>;

/** メンバーシップが無ければmemberロールで作成する。 */
async function ensureMembershipCreated(
  deps: AcceptDeps,
  groupId: string,
  userId: string,
  now: number,
): Promise<void> {
  const existingMembership = await deps.memberships.findByGroupAndUser(groupId, userId);
  if (existingMembership === null) {
    await deps.memberships.insert({
      groupId,
      userId,
      role: "member",
      createdAt: now,
      updatedAt: now,
    });
  }
}

/** 招待をacceptedへ終端化し、同じメール宛ての他招待をrevokeする。 */
async function markInvitationAccepted(
  deps: AcceptDeps,
  invite: { id: string; groupId: string; email: string },
  acceptedUserId: string,
  now: number,
): Promise<void> {
  await deps.invitations.patch(invite.id, {
    status: "accepted",
    acceptedByUserId: acceptedUserId,
    acceptedAt: now,
    updatedAt: now,
  });
  await deps.invitationCleanup.revokeForEmail(invite.groupId, invite.email);
}
