import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireSystemAdminTokenIdentifier } from "./lib/systemAdminAuth";
import {
  createServiceInvitationCommitDeps,
  createServiceInvitationEnrichDeps,
  createServiceInvitationReadDeps,
} from "../lib/convex/systemAdmin/serviceInvitationDeps";
import {
  assertServiceInvitationRecipientDeliverable,
  cancelServiceInvitationEmailJobs,
  authorizeServiceInvitationAdmin,
  beginServiceInvitationRevokeOperation,
  commitServiceInvitationResend,
  commitServiceInvitationSend,
  enrichServiceInvitationList,
  finalizeServiceInvitationRevokeOperation,
  findPendingGroupInvitationForClerkInvitation,
  prepareServiceInvitationOperation,
  prepareServiceInvitationSend,
} from "../lib/usecase/systemAdmin/serviceInvitation";
import { transactionalEmailJobStatusValidator } from "./email/model";
import { SERVICE_INVITATION_REVOCATION_OPERATION_TYPE } from "../lib/domain/systemAdmin/serviceInvitation";

/**
 * 管理者画面のシステム招待が使う internal 関数。action（systemAdminInvitationAction）からだけ呼ぶ。
 * どの関数も呼び出しごとに requireSystemAdminActor で認可する（action 側の確認だけに頼らない）。
 */
export const authorizeAdmin = internalQuery({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
    return await authorizeServiceInvitationAdmin(createServiceInvitationReadDeps(ctx), {
      tokenIdentifier,
    });
  },
});

export const prepareSend = internalQuery({
  args: { email: v.string(), reason: v.string() },
  returns: v.object({ email: v.string(), reason: v.string() }),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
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
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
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
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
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
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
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
    revokeOperationId: v.optional(v.string()),
    recreated: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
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
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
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
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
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
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
    await authorizeServiceInvitationAdmin(createServiceInvitationReadDeps(ctx), {
      tokenIdentifier,
    });
    const operations = await ctx.db
      .query("systemAdminInvitationOperations")
      .withIndex("by_clerk_invitation_id_and_type", (q) =>
        q
          .eq("clerkInvitationId", args.clerkInvitationId)
          .eq("type", SERVICE_INVITATION_REVOCATION_OPERATION_TYPE),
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

export const cancelEmailJobs = internalMutation({
  args: { clerkInvitationId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
    return await cancelServiceInvitationEmailJobs(createServiceInvitationCommitDeps(ctx), {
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
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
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

export const enrichList = internalMutation({
  args: {
    clerkInvitationIds: v.array(v.string()),
    groupIds: v.array(v.string()),
    queryHash: v.string(),
    resultCount: v.number(),
  },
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
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
    return await enrichServiceInvitationList(createServiceInvitationEnrichDeps(ctx), {
      tokenIdentifier,
      ...args,
    });
  },
});
