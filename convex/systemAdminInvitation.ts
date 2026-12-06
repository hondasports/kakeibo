import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import {
  createServiceInvitationCommitDeps,
  createServiceInvitationReadDeps,
} from "../lib/convex/systemAdmin/serviceInvitationDeps";
import {
  assertServiceInvitationRecipientDeliverable,
  cancelServiceInvitationEmailJobs,
  authorizeServiceInvitationAdmin,
  beginServiceInvitationRevokeOperation,
  commitServiceInvitationResend,
  commitServiceInvitationRevoke,
  commitServiceInvitationSend,
  enrichServiceInvitationList,
  finalizeServiceInvitationRevokeOperation,
  findPendingGroupInvitationForClerkInvitation,
  prepareServiceInvitationOperation,
  prepareServiceInvitationSend,
  recordServiceInvitationRevokeFailure,
} from "../lib/usecase/systemAdmin/serviceInvitation";
import { transactionalEmailJobStatusValidator } from "./email/model";

/**
 * 管理者画面のシステム招待が使う internal 関数。action（systemAdminInvitationAction）からだけ呼ぶ。
 * どの関数も呼び出しごとに requireSystemAdminActor で認可する（action 側の確認だけに頼らない）。
 */
async function requireTokenIdentifier(ctx: Pick<QueryCtx, "auth"> | Pick<MutationCtx, "auth">) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("システム管理者権限が必要です");
  return identity.tokenIdentifier;
}

export const authorizeAdmin = internalQuery({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    return await authorizeServiceInvitationAdmin(createServiceInvitationReadDeps(ctx), {
      tokenIdentifier,
    });
  },
});

export const prepareSend = internalQuery({
  args: { email: v.string(), reason: v.string() },
  returns: v.object({ email: v.string(), reason: v.string() }),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    return await prepareServiceInvitationSend(createServiceInvitationReadDeps(ctx), {
      tokenIdentifier,
      ...args,
    });
  },
});

export const prepareOperation = internalQuery({
  args: { reason: v.string() },
  returns: v.object({ reason: v.string() }),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    return await prepareServiceInvitationOperation(createServiceInvitationReadDeps(ctx), {
      tokenIdentifier,
      ...args,
    });
  },
});

export const assertDeliverable = internalQuery({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    return await assertServiceInvitationRecipientDeliverable(createServiceInvitationReadDeps(ctx), {
      tokenIdentifier,
      ...args,
    });
  },
});

export const commitSend = internalMutation({
  args: {
    clerkInvitationId: v.string(),
    email: v.string(),
    invitationUrl: v.string(),
    reason: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    return await commitServiceInvitationSend(createServiceInvitationCommitDeps(ctx), {
      tokenIdentifier,
      ...args,
    });
  },
});

export const commitResend = internalMutation({
  args: {
    clerkInvitationId: v.string(),
    email: v.string(),
    invitationUrl: v.string(),
    reason: v.string(),
    nonce: v.string(),
    expiresAt: v.optional(v.number()),
    previousClerkInvitationId: v.optional(v.string()),
    recreated: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    return await commitServiceInvitationResend(createServiceInvitationCommitDeps(ctx), {
      tokenIdentifier,
      ...args,
    });
  },
});

export const beginRevoke = internalMutation({
  args: {
    operationId: v.string(),
    clerkInvitationId: v.string(),
    email: v.string(),
    reason: v.string(),
  },
  returns: v.object({ operationId: v.string(), status: v.string() }),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    const operation = await beginServiceInvitationRevokeOperation(
      createServiceInvitationCommitDeps(ctx),
      { tokenIdentifier, ...args },
    );
    return { operationId: operation.operationId, status: operation.status };
  },
});

export const finalizeRevoke = internalMutation({
  args: { operationId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    return await finalizeServiceInvitationRevokeOperation(createServiceInvitationCommitDeps(ctx), {
      tokenIdentifier,
      ...args,
    });
  },
});

export const findRevokeOperation = internalQuery({
  args: { clerkInvitationId: v.string() },
  returns: v.union(v.null(), v.object({ operationId: v.string(), status: v.string() })),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    await authorizeServiceInvitationAdmin(createServiceInvitationReadDeps(ctx), {
      tokenIdentifier,
    });
    const operations = await ctx.db
      .query("systemAdminInvitationOperations")
      .withIndex("by_clerk_invitation_id_and_type", (q) =>
        q.eq("clerkInvitationId", args.clerkInvitationId).eq("type", "revoke"),
      )
      .take(10);
    const operation = operations.reduce<(typeof operations)[number] | null>(
      (best, current) => (best === null || current.createdAt > best.createdAt ? current : best),
      null,
    );
    return operation === null
      ? null
      : { operationId: operation.operationId, status: operation.status };
  },
});

export const commitRevoke = internalMutation({
  args: { clerkInvitationId: v.string(), email: v.string(), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    return await commitServiceInvitationRevoke(createServiceInvitationCommitDeps(ctx), {
      tokenIdentifier,
      ...args,
    });
  },
});

export const cancelEmailJobs = internalMutation({
  args: { clerkInvitationId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    return await cancelServiceInvitationEmailJobs(createServiceInvitationCommitDeps(ctx), {
      tokenIdentifier,
      ...args,
    });
  },
});

export const recordRevokeFailure = internalMutation({
  args: { clerkInvitationId: v.string(), email: v.string(), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    return await recordServiceInvitationRevokeFailure(createServiceInvitationCommitDeps(ctx), {
      tokenIdentifier,
      ...args,
    });
  },
});

export const findPendingGroupInvitation = internalQuery({
  args: { groupInvitationToken: v.string(), clerkInvitationId: v.string() },
  returns: v.union(
    v.null(),
    v.object({ groupId: v.id("groups"), invitationId: v.id("groupInvitations") }),
  ),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    const found = await findPendingGroupInvitationForClerkInvitation(
      createServiceInvitationReadDeps(ctx),
      { tokenIdentifier, ...args },
    );
    return found === null
      ? null
      : {
          groupId: found.groupId as Id<"groups">,
          invitationId: found.invitationId as Id<"groupInvitations">,
        };
  },
});

export const enrichList = internalQuery({
  args: { clerkInvitationIds: v.array(v.string()), groupIds: v.array(v.string()) },
  returns: v.object({
    groupNames: v.array(v.object({ groupId: v.string(), name: v.string() })),
    emailStatuses: v.array(
      v.object({
        clerkInvitationId: v.string(),
        status: transactionalEmailJobStatusValidator,
        errorCode: v.optional(v.string()),
        updatedAt: v.number(),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireTokenIdentifier(ctx);
    return await enrichServiceInvitationList(createServiceInvitationReadDeps(ctx), {
      tokenIdentifier,
      ...args,
    });
  },
});
