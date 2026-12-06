import type { buildClerkInvitationParams } from "../../domain/groups/clerkInvitations";
import {
  buildGroupInvitationRecordInput,
  ClerkInvitationDomainError,
  requireInvitationGroup,
  resolveInvitationEmail,
  type InvitationGroupRecord,
} from "../../domain/groups/invitationFlow";

type CompleteGroupInvitationWithEmailInput = {
  groupId: string;
  email: string;
  token: string;
  invitedByUserId: string;
  clerkInvitationId: string;
  invitationUrl: string;
};

export type ClerkInvitationStore = {
  getMyGroup: () => Promise<InvitationGroupRecord | null>;
  getAuthenticatedUserId: () => Promise<string>;
  createGroupInvitationRecord: (
    input: ReturnType<typeof buildGroupInvitationRecordInput>,
  ) => Promise<unknown>;
  completeGroupInvitationWithEmail: (
    input: CompleteGroupInvitationWithEmailInput,
  ) => Promise<unknown>;
  deletePendingGroupInvitationRecordByToken: (
    token: string,
    clerkInvitationId?: string,
  ) => Promise<unknown>;
  cancelPendingGroupInvitation: (invitationId: string) => Promise<{ clerkInvitationIds: string[] }>;
};

export type InviteClerkServices = {
  createToken: () => string;
  buildRedirectUrl: (rawRedirectUrl: string, token: string) => string;
  buildClerkInvitationParams: (
    email: string,
    redirectUrl: string,
    groupId: string,
    token: string,
  ) => ReturnType<typeof buildClerkInvitationParams>;
  getClerk: () => {
    invitations: {
      revokeInvitation: (invitationId: string) => Promise<unknown>;
      createInvitation: (
        params: ReturnType<typeof buildClerkInvitationParams>,
      ) => Promise<{ id: string; url?: string | null }>;
    };
  };
  warn: (message: string, errorName: string) => void;
};

export type CancelClerkServices = {
  getClerk: () => {
    invitations: {
      revokeInvitation: (invitationId: string) => Promise<unknown>;
    };
  };
  warn: (message: string, errorName: string) => void;
};

export type InviteMemberResult = {
  token: string;
  clerkInvitationId: string;
  clerkOrganizationId: string | null;
};

/** 予約済みレコードを削除し、作成済みならClerk側の招待もrevokeする。失敗はwarnに留めて元例外を優先する。 */
async function rollbackReservedInvitation(
  store: ClerkInvitationStore,
  services: InviteClerkServices,
  token: string,
  invitation: { id: string } | undefined,
) {
  try {
    await store.deletePendingGroupInvitationRecordByToken(token, invitation?.id);
  } catch (cleanupError) {
    services.warn(
      "[groups.clerkInvitations.inviteMember] failed to clean up reserved invitation",
      cleanupError instanceof Error ? cleanupError.name : "UnknownError",
    );
  }
  if (invitation !== undefined) {
    try {
      await services.getClerk().invitations.revokeInvitation(invitation.id);
    } catch (revokeError) {
      services.warn(
        "[groups.clerkInvitations.inviteMember] failed to revoke Clerk invitation",
        revokeError instanceof Error ? revokeError.name : "UnknownError",
      );
    }
  }
}

export async function inviteMember(
  store: ClerkInvitationStore,
  services: InviteClerkServices,
  args: { email: string; redirectUrl: string },
): Promise<InviteMemberResult> {
  // 形式不正・過長のアドレスは DB アクセスや Clerk 呼び出しより前に弾く
  const email = resolveInvitationEmail(args.email);
  const group = requireInvitationGroup(await store.getMyGroup());
  const currentUserId = await store.getAuthenticatedUserId();

  const token = services.createToken();
  const redirectUrl = services.buildRedirectUrl(args.redirectUrl, token);

  const baseRecord = {
    groupId: group._id,
    email,
    token,
    invitedByUserId: currentUserId,
  };
  await store.createGroupInvitationRecord(buildGroupInvitationRecordInput(baseRecord));

  // invitation は作成直後に代入する。record登録で失敗した場合でもrollbackがrevokeできるようにするため。
  let invitation: { id: string; url?: string | null } | undefined;
  try {
    const clerk = services.getClerk();
    invitation = await clerk.invitations.createInvitation(
      services.buildClerkInvitationParams(email, redirectUrl, group._id, token),
    );
    if (!invitation.url) {
      throw new ClerkInvitationDomainError("招待メールの送信準備に失敗しました");
    }
    await store.completeGroupInvitationWithEmail({
      ...baseRecord,
      clerkInvitationId: invitation.id,
      invitationUrl: invitation.url,
    });
  } catch (caughtError) {
    await rollbackReservedInvitation(store, services, token, invitation);
    throw caughtError;
  }

  return {
    token,
    clerkInvitationId: invitation.id,
    clerkOrganizationId: group.clerkOrganizationId,
  };
}

export async function cancelPendingGroupInvitation(
  store: ClerkInvitationStore,
  services: CancelClerkServices,
  args: { invitationId: string },
): Promise<null> {
  requireInvitationGroup(await store.getMyGroup());

  const { clerkInvitationIds } = await store.cancelPendingGroupInvitation(args.invitationId);

  const clerk = services.getClerk();
  for (const clerkInvitationId of clerkInvitationIds) {
    try {
      await clerk.invitations.revokeInvitation(clerkInvitationId);
    } catch (caughtError) {
      services.warn(
        "[groups.clerkInvitations.cancelPendingGroupInvitation] failed to revoke Clerk invitation",
        caughtError instanceof Error ? caughtError.name : "UnknownError",
      );
    }
  }

  return null;
}
