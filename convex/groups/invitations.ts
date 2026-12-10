import { ConvexError, v } from "convex/values";
import { requireGroupMembershipForGroup } from "./membership";
import { assertGroupOwnerRole } from "./adminGuards";
import { internalMutation, internalQuery } from "../_generated/server";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { assertEmailCanBeInvitedToGroup as assertEmailCanBeInvitedToGroupUsecase } from "../../lib/usecase/groups/assertEmailCanBeInvitedToGroup";
import { createGroupInvitationRecord as createGroupInvitationRecordUsecase } from "../../lib/usecase/groups/createGroupInvitationRecord";
import { completeGroupInvitationWithEmail as completeGroupInvitationWithEmailUsecase } from "../../lib/usecase/groups/completeGroupInvitationWithEmail";
import { createEnqueueJobDeps } from "../../lib/convex/email/emailDeps";
import { deletePendingGroupInvitationRecordByToken as deletePendingGroupInvitationRecordByTokenUsecase } from "../../lib/usecase/groups/deletePendingGroupInvitationRecordByToken";
import {
  createGroupMutationDeps,
  createGroupQueryDeps,
} from "../../lib/convex/groups/groupUsecaseDeps";

export {
  dedupePendingGroupInvitationsByEmail,
  getInvitationEmailKey,
  invitationEmailsMatch,
  invitationEmailsMatchAny,
  sortPendingGroupInvitationsForDisplay,
} from "./lib/groupEmailMatching";

export {
  revokePendingGroupInvitationsForEmailInGroup,
  cancelPendingGroupInvitationHandler,
} from "../../lib/convex/groups/invitationHandlers/revoke";
export { revokeGroupInvitationsForEmailInGroup } from "../../lib/convex/groups/invitationHandlers/staleCleanup";
export {
  previewGroupInvitationForVerifiedEmailsHandler,
  acceptGroupInvitationForVerifiedEmailsHandler,
  acceptGroupInvitationHandler,
} from "../../lib/convex/groups/invitationHandlers/accept";

import {
  previewGroupInvitationForVerifiedEmailsHandler,
  acceptGroupInvitationForVerifiedEmailsHandler,
} from "../../lib/convex/groups/invitationHandlers/accept";
import { cancelPendingGroupInvitationHandler } from "../../lib/convex/groups/invitationHandlers/revoke";
import { settleGroupInvitationExpiry as settleGroupInvitationExpiryUsecase } from "../../lib/usecase/groups/settleGroupInvitationExpiry";

/** 所属チェックと承認済み（まだ所属中）チェック。pending の無効化は呼び出し前に revoke すること。 */
export async function assertEmailCanBeInvitedToGroupHandler(
  ctx: Pick<QueryCtx, "db">,
  args: { groupId: Id<"groups">; email: string },
) {
  return await assertEmailCanBeInvitedToGroupUsecase(createGroupQueryDeps(ctx), args);
}

export async function createGroupInvitationRecordHandler(
  ctx: MutationCtx,
  args: {
    groupId: Id<"groups">;
    email: string;
    token: string;
    invitedByUserId: string;
    clerkInvitationId?: string;
  },
) {
  const membership = await requireGroupMembershipForGroup(ctx, args.groupId);
  assertGroupOwnerRole(membership.role);
  if (membership.userId !== args.invitedByUserId || (await ctx.db.get(args.groupId)) === null) {
    throw new ConvexError("招待を作成する権限がありません");
  }
  const invitationId = await createGroupInvitationRecordUsecase(createGroupMutationDeps(ctx), args);
  return invitationId as Id<"groupInvitations">;
}

export async function completeGroupInvitationWithEmailHandler(
  ctx: MutationCtx,
  args: {
    groupId: Id<"groups">;
    email: string;
    token: string;
    invitedByUserId: string;
    clerkInvitationId: string;
    invitationUrl: string;
  },
) {
  const membership = await requireGroupMembershipForGroup(ctx, args.groupId);
  assertGroupOwnerRole(membership.role);
  if (membership.userId !== args.invitedByUserId || (await ctx.db.get(args.groupId)) === null) {
    throw new ConvexError("招待を作成する権限がありません");
  }
  const invitationId = await completeGroupInvitationWithEmailUsecase(
    { ...createGroupMutationDeps(ctx), email: createEnqueueJobDeps(ctx) },
    args,
  );
  return invitationId as Id<"groupInvitations">;
}

export async function deletePendingGroupInvitationRecordByTokenHandler(
  ctx: MutationCtx,
  args: { token: string; clerkInvitationId?: string },
) {
  const invitationId = await deletePendingGroupInvitationRecordByTokenUsecase(
    createGroupMutationDeps(ctx),
    args,
  );
  return invitationId === null ? null : (invitationId as Id<"groupInvitations">);
}

export const cancelPendingGroupInvitation = internalMutation({
  args: { invitationId: v.id("groupInvitations") },
  returns: v.object({ clerkInvitationIds: v.array(v.string()) }),
  handler: cancelPendingGroupInvitationHandler,
});

export const assertEmailCanBeInvitedToGroup = internalQuery({
  args: { groupId: v.id("groups"), email: v.string() },
  handler: assertEmailCanBeInvitedToGroupHandler,
});

export const createGroupInvitationRecord = internalMutation({
  args: {
    groupId: v.id("groups"),
    email: v.string(),
    token: v.string(),
    invitedByUserId: v.string(),
    clerkInvitationId: v.optional(v.string()),
  },
  handler: createGroupInvitationRecordHandler,
});

export const completeGroupInvitationWithEmail = internalMutation({
  args: {
    groupId: v.id("groups"),
    email: v.string(),
    token: v.string(),
    invitedByUserId: v.string(),
    clerkInvitationId: v.string(),
    invitationUrl: v.string(),
  },
  handler: completeGroupInvitationWithEmailHandler,
});

export const deletePendingGroupInvitationRecordByToken = internalMutation({
  args: { token: v.string(), clerkInvitationId: v.optional(v.string()) },
  handler: deletePendingGroupInvitationRecordByTokenHandler,
});

export const acceptGroupInvitationForVerifiedEmails = internalMutation({
  args: {
    token: v.string(),
    acceptedUserId: v.string(),
    acceptedEmails: v.array(v.string()),
    switchActiveGroup: v.optional(v.boolean()),
    expectedActiveGroupId: v.optional(v.id("groups")),
  },
  handler: acceptGroupInvitationForVerifiedEmailsHandler,
});

/** 期限切れpending招待をexpiredへ確定する。拒否を返す本体mutationとは分離し、actionから先に呼ぶ。 */
export const settleGroupInvitationExpiry = internalMutation({
  args: { token: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await settleGroupInvitationExpiryUsecase(createGroupMutationDeps(ctx), args);
    return null;
  },
});

// preview も internalMutation とする。期限切れ招待を遅延的に expired へ進める書き込みを
// preview 時の判定でも行うためで、query では書き込めない。
export const previewGroupInvitationForVerifiedEmails = internalMutation({
  args: {
    token: v.string(),
    acceptedUserId: v.string(),
    acceptedEmails: v.array(v.string()),
  },
  handler: previewGroupInvitationForVerifiedEmailsHandler,
});
