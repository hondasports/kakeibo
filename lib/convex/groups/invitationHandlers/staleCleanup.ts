import type { MutationCtx, QueryCtx } from "../../../../convex/_generated/server";
import { ConvexError } from "convex/values";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  invitationEmailsMatch,
  normalizeEmail,
} from "../../../../convex/groups/lib/groupEmailMatching";
import { readQueryDoc, readQueryDocs } from "../../../../convex/groups/lib/groupQueryHelpers";
import { assessGroupInvitationStaleness } from "../../../domain/groups/groupInvitation";
import { createInvitationOpenEmailJobCanceller } from "../../email/invitationEmailJobs";

export async function assertGroupInvitationIssuedAfterLastRemoval(
  ctx: Pick<QueryCtx, "db">,
  invitationId: Id<"groupInvitations">,
  userId: string,
) {
  const invitation = await ctx.db.get(invitationId);
  if (invitation === null) {
    throw new ConvexError("招待が見つかりません");
  }
  const [lastRemoval] = await ctx.db
    .query("managementAuditLogs")
    .withIndex("by_group_id_and_target_id_and_action", (q) =>
      q.eq("groupId", invitation.groupId).eq("targetId", userId).eq("action", "member_removed"),
    )
    .order("desc")
    .take(1);
  const user = await readQueryDoc(
    ctx.db.query("users").withIndex("by_token_identifier", (q) => q.eq("userId", userId)),
  );
  const adminRemovals =
    user === null
      ? []
      : await Promise.all(
          (["system_admin_membership_removed", "system_admin_membership_transferred"] as const).map(
            async (action) => {
              const [removal] = await ctx.db
                .query("systemAdminAuditLogs")
                .withIndex("by_source_group_id_and_target_user_id_and_action_and_result", (q) =>
                  q
                    .eq("sourceGroupId", invitation.groupId)
                    .eq("targetUserId", user._id)
                    .eq("action", action)
                    .eq("result", "success"),
                )
                .order("desc")
                .take(1);
              return removal;
            },
          ),
        );
  if (
    [lastRemoval, ...adminRemovals].some(
      (removal) => removal && invitation._creationTime <= removal._creationTime,
    )
  ) {
    throw new ConvexError("この招待では参加できません。オーナーに新しい招待を依頼してください。");
  }
}

type StaleCheckInvitation = {
  _id: Id<"groupInvitations">;
  status: "pending" | "accepted" | "revoked" | "expired";
  email: string;
  acceptedByUserId?: string;
};

/** メール一致・stale判定・membership有無から、この招待を掃除対象に集めるかを判定する。 */
async function isStaleInvitationForCollection(
  ctx: Pick<QueryCtx, "db">,
  groupId: Id<"groups">,
  normalizedEmail: string,
  invitation: StaleCheckInvitation,
): Promise<boolean> {
  if (!invitationEmailsMatch(normalizedEmail, invitation.email)) {
    return false;
  }
  const assessment = assessGroupInvitationStaleness(invitation);
  if (assessment === "stale") {
    return true;
  }
  if (assessment === "keep") {
    return false;
  }

  const membership = await readQueryDoc(
    ctx.db
      .query("groupMembers")
      .withIndex("by_group_id_and_user_id", (q) =>
        q.eq("groupId", groupId).eq("userId", invitation.acceptedByUserId!),
      ),
  );
  return membership === null;
}

async function collectStaleGroupInvitationIdsForEmail(
  ctx: Pick<QueryCtx, "db">,
  groupId: Id<"groups">,
  email: string,
) {
  const normalizedEmail = normalizeEmail(email);
  const invitationIds = new Set<Id<"groupInvitations">>();

  const considerInvitation = async (invitation: StaleCheckInvitation) => {
    if (await isStaleInvitationForCollection(ctx, groupId, normalizedEmail, invitation)) {
      invitationIds.add(invitation._id);
    }
  };

  const exactInvitations = await readQueryDocs(
    ctx.db
      .query("groupInvitations")
      .withIndex("by_group_id_and_email", (q) =>
        q.eq("groupId", groupId).eq("email", normalizedEmail),
      ),
  );
  for (const invitation of exactInvitations) {
    await considerInvitation(invitation);
  }

  for (const status of ["pending", "accepted"] as const) {
    const invitations = await readQueryDocs(
      ctx.db
        .query("groupInvitations")
        .withIndex("by_group_id_and_status", (q) => q.eq("groupId", groupId).eq("status", status)),
    );
    for (const invitation of invitations) {
      await considerInvitation(invitation);
    }
  }

  return invitationIds;
}

/** 再招待・再送前に、同一メールの古い pending と所属外の accepted を無効化する */
export async function revokeGroupInvitationsForEmailInGroup(
  ctx: MutationCtx,
  groupId: Id<"groups">,
  email: string,
) {
  const now = Date.now();
  const invitationIds = await collectStaleGroupInvitationIdsForEmail(ctx, groupId, email);

  const openEmailJobs = createInvitationOpenEmailJobCanceller(ctx, "group_invitation");
  for (const invitationId of invitationIds) {
    const invitation = await ctx.db.get(invitationId);
    await ctx.db.patch(invitationId, { status: "revoked", updatedAt: now });
    if (invitation?.status === "pending" && invitation.clerkInvitationId) {
      await openEmailJobs.cancelOpen(invitation.clerkInvitationId, now);
    }
  }
}
