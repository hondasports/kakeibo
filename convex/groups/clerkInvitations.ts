"use node";

import { action, type ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { ConvexError, v } from "convex/values";
import type { GroupInvitationPreview } from "../../lib/domain/groups/groupInvitation";
import { normalizeEmail } from "../../lib/domain/users/email";
import type { Id } from "../_generated/dataModel";
import {
  cancelPendingGroupInvitationHandler,
  inviteMemberHandler,
  getClerkClient,
} from "../../lib/convex/groups/clerkInvitationLib/inviteActions";
import {
  getClerkUserDisplayName,
  getPrimaryVerifiedClerkEmailAddress,
  getVerifiedClerkEmailAddresses,
  type ClerkUserWithEmails,
} from "../../lib/domain/users/clerkProfile";

export {
  buildClerkInvitationParams,
  buildInvitationRedirectUrl,
  getConfiguredRedirectOrigins,
  isAllowedRedirectOrigin,
} from "../../lib/convex/groups/clerkInvitationLib/redirectUrls";
export {
  getClerkUserDisplayName,
  getPrimaryVerifiedClerkEmailAddress,
  getVerifiedClerkEmailAddresses,
} from "../../lib/domain/users/clerkProfile";
export {
  cancelPendingGroupInvitationHandler,
  inviteMemberHandler,
} from "../../lib/convex/groups/clerkInvitationLib/inviteActions";

export const inviteMember = action({
  args: {
    email: v.string(),
    redirectUrl: v.string(),
  },
  handler: inviteMemberHandler,
});

export const cancelPendingGroupInvitation = action({
  args: {
    invitationId: v.id("groupInvitations"),
  },
  returns: v.null(),
  handler: cancelPendingGroupInvitationHandler,
});

async function resolveInvitationRecipient(ctx: ActionCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) {
    throw new ConvexError("Not authenticated");
  }

  // 受諾候補は Clerk API で verified と確認できたメールだけにする。
  // identity.email は検証状態を表さないため候補に入れず、照会に失敗した場合は
  // 安全側に倒して拒否する（fail-open で未検証メールの招待を受諾させない）。
  let user: ClerkUserWithEmails;
  try {
    const clerk = getClerkClient();
    user = (await clerk.users.getUser(identity.subject)) as ClerkUserWithEmails;
  } catch (caughtError) {
    console.warn(
      "[groups.clerkInvitations] failed to fetch Clerk user emails; rejecting invitation acceptance",
      caughtError instanceof Error ? caughtError.name : "UnknownError",
    );
    throw new ConvexError("メールアドレスの確認に失敗しました。時間をおいて再度お試しください");
  }

  const acceptedEmails = new Set<string>();
  for (const email of getVerifiedClerkEmailAddresses(user)) {
    acceptedEmails.add(email);
  }
  // プロフィール補完は受諾判定ではないため、従来どおり identity の値も使う。
  const identityProfileEmail =
    identity.email == null ? undefined : (normalizeEmail(identity.email) ?? "");
  const profileEmail = getPrimaryVerifiedClerkEmailAddress(user) ?? identityProfileEmail;
  const displayName = getClerkUserDisplayName(user, profileEmail);

  return { identity, acceptedEmails: [...acceptedEmails], displayName, profileEmail };
}

export const previewInvitation = action({
  args: { token: v.string() },
  handler: async (ctx, args): Promise<GroupInvitationPreview> => {
    const { identity, acceptedEmails } = await resolveInvitationRecipient(ctx);
    // 期限切れの確定を先に行う。本体mutation内で patch→throw すると rollback で
    // 確定が取り消され、招待が pending のまま残り続けるため分離している。
    await ctx.runMutation(internal.groups.invitations.settleGroupInvitationExpiry, {
      token: args.token,
    });
    return await ctx.runMutation(
      internal.groups.invitations.previewGroupInvitationForVerifiedEmails,
      {
        token: args.token,
        acceptedUserId: identity.tokenIdentifier,
        acceptedEmails,
      },
    );
  },
});

export const acceptInvitation = action({
  args: {
    token: v.string(),
    switchActiveGroup: v.optional(v.boolean()),
    expectedActiveGroupId: v.optional(v.id("groups")),
  },
  handler: async (ctx, args): Promise<Id<"groups">> => {
    const { identity, acceptedEmails, displayName, profileEmail } =
      await resolveInvitationRecipient(ctx);
    await ctx.runMutation(internal.users.internal.upsertUserProfile, {
      userId: identity.tokenIdentifier,
      displayName,
      ...(profileEmail ? { email: profileEmail } : {}),
    });

    await ctx.runMutation(internal.groups.invitations.settleGroupInvitationExpiry, {
      token: args.token,
    });
    return await ctx.runMutation(
      internal.groups.invitations.acceptGroupInvitationForVerifiedEmails,
      {
        ...args,
        acceptedUserId: identity.tokenIdentifier,
        acceptedEmails,
      },
    );
  },
});
