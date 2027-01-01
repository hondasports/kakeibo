/**
 * AccountDeletionResidualIdentifierStore の Convex 実装。
 */
import type { MutationCtx } from "../../../convex/_generated/server";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import {
  DELETED_USER_PLACEHOLDER_ID,
  type AccountDeletionResidualIdentifierStore,
} from "../../domain/accountDeletion/residualIdentifierStore";
import { invitationEmailsMatch } from "../../domain/groups/email";
import { normalizeEmail } from "../../domain/users/email";
import { createInvitationOpenEmailJobCanceller } from "../email/invitationEmailJobs";

/** 同じメールを使う別のアカウントが受諾した招待か。 */
function isAcceptedByOther(invitation: Doc<"groupInvitations">, userId: string) {
  return invitation.acceptedByUserId !== undefined && invitation.acceptedByUserId !== userId;
}

export function createAccountDeletionResidualIdentifierStore(
  ctx: Pick<MutationCtx, "db">,
): AccountDeletionResidualIdentifierStore {
  const emailJobs = createInvitationOpenEmailJobCanceller(ctx, "group_invitation");

  async function deleteInvitation(invitation: Doc<"groupInvitations">) {
    if (invitation.clerkInvitationId) {
      await emailJobs.cancelOpen(invitation.clerkInvitationId, Date.now());
    }
    await ctx.db.delete(invitation._id);
  }

  return {
    async clearCreator(table, userId, limit) {
      const docs = await ctx.db
        .query(table)
        .withIndex("by_created_by_user_id", (q) => q.eq("createdByUserId", userId))
        .take(limit);
      for (const doc of docs) await ctx.db.patch(doc._id, { createdByUserId: undefined });
      return docs.length;
    },
    async deleteAcceptedInvitations(userId, limit) {
      const docs = await ctx.db
        .query("groupInvitations")
        .withIndex("by_accepted_by_user_id", (q) => q.eq("acceptedByUserId", userId))
        .take(limit);
      for (const doc of docs) await deleteInvitation(doc);
      return docs.length;
    },
    async deleteInvitationsForEmail({ email, userId, issuedAtOrBefore }, limit) {
      const normalizedEmail = normalizeEmail(email);
      if (!normalizedEmail) return 0;
      const targets: Doc<"groupInvitations">[] = [];
      const invitations = ctx.db
        .query("groupInvitations")
        .withIndex("by_email", (q) => q.eq("email", normalizedEmail));
      for await (const invitation of invitations) {
        if (invitation.createdAt > issuedAtOrBefore) continue;
        if (isAcceptedByOther(invitation, userId)) continue;
        targets.push(invitation);
        if (targets.length >= limit) break;
      }
      for (const invitation of targets) await deleteInvitation(invitation);
      return targets.length;
    },
    async deleteGroupInvitationsForEmail({ groupId, email, userId }) {
      const invitations = ctx.db
        .query("groupInvitations")
        .withIndex("by_group_id", (q) => q.eq("groupId", groupId as Id<"groups">));
      const targets: Doc<"groupInvitations">[] = [];
      for await (const invitation of invitations) {
        if (!invitationEmailsMatch(email, invitation.email)) continue;
        if (!isAcceptedByOther(invitation, userId)) targets.push(invitation);
      }
      for (const invitation of targets) await deleteInvitation(invitation);
    },
    async anonymizeSentInvitations(userId, limit) {
      const docs = await ctx.db
        .query("groupInvitations")
        .withIndex("by_invited_by_user_id", (q) => q.eq("invitedByUserId", userId))
        .take(limit);
      for (const doc of docs) {
        await ctx.db.patch(doc._id, { invitedByUserId: DELETED_USER_PLACEHOLDER_ID });
      }
      return docs.length;
    },
  };
}
