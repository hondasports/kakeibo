"use node";

import { randomUUID } from "node:crypto";
import { v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import type { ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getClerkClient } from "../lib/convex/groups/clerkInvitationLib/inviteActions";
import { buildServiceInvitationRedirectUrl } from "../lib/convex/groups/clerkInvitationLib/redirectUrls";
import {
  SERVICE_INVITATION_ORIGIN_KINDS,
  SERVICE_INVITATION_STATUSES,
  buildResendNonce,
} from "../lib/domain/systemAdmin/serviceInvitation";
import {
  listServiceInvitations,
  resendServiceInvitation,
  revokeServiceInvitation,
  sendServiceInvitation,
  type ClerkInvitationPort,
  type ServiceInvitationBackendPort,
  type ServiceInvitationFlowDeps,
} from "../lib/usecase/systemAdmin/serviceInvitationFlow";
import { systemAdminPendingInvitationRevokeHandler } from "./systemAdminPendingInvitationAction";
import { transactionalEmailJobStatusValidator } from "./email/model";
import { runSystemAdminReverifiedOperation } from "./systemAdminReverification";
import { strictReverificationHintValidator } from "./lib/strictReverificationHint";

type Ctx = Pick<ActionCtx, "runQuery" | "runMutation">;

/** Clerkの呼び出しは使う時に初めてクライアントを作る（認可に失敗した呼び出しでは作らない）。 */
function createClerkPort(): ClerkInvitationPort {
  return {
    createInvitation: (params) => getClerkClient().invitations.createInvitation(params),
    revokeInvitation: (invitationId) => getClerkClient().invitations.revokeInvitation(invitationId),
    async getInvitationList(params) {
      const { data, totalCount } = await getClerkClient().invitations.getInvitationList({
        ...params,
        orderBy: "-created_at",
      });
      return {
        totalCount,
        data: data.map((invitation) => ({
          id: invitation.id,
          emailAddress: invitation.emailAddress,
          status: invitation.status,
          publicMetadata: invitation.publicMetadata,
          createdAt: invitation.createdAt,
          // SDKの Invitation 型には expires_at が無いため、レスポンスの生データから読む。
          expiresAt: readExpiresAt(invitation.raw),
          ...(invitation.url === undefined ? {} : { url: invitation.url }),
        })),
      };
    },
  };
}

function readExpiresAt(raw: unknown): number | null {
  const value = (raw as { expires_at?: unknown } | null)?.expires_at;
  return typeof value === "number" ? value : null;
}

function createBackendPort(ctx: Ctx): ServiceInvitationBackendPort {
  return {
    authorize: () => ctx.runQuery(internal.systemAdminInvitation.authorizeAdmin, {}),
    prepareSend: (args) => ctx.runQuery(internal.systemAdminInvitation.prepareSend, args),
    prepareOperation: (args) => ctx.runQuery(internal.systemAdminInvitation.prepareOperation, args),
    assertDeliverable: (args) =>
      ctx.runQuery(internal.systemAdminInvitation.assertDeliverable, args),
    commitSend: (args) => ctx.runMutation(internal.systemAdminInvitation.commitSend, args),
    commitResend: (args) => ctx.runMutation(internal.systemAdminInvitation.commitResend, args),
    beginRevoke: (args) => ctx.runMutation(internal.systemAdminInvitation.beginRevoke, args),
    finalizeRevoke: (args) => ctx.runMutation(internal.systemAdminInvitation.finalizeRevoke, args),
    findRevokeOperation: (args) =>
      ctx.runQuery(internal.systemAdminInvitation.findRevokeOperation, args),
    cancelEmailJobs: (args) =>
      ctx.runMutation(internal.systemAdminInvitation.cancelEmailJobs, args),
    findPendingGroupInvitation: (args) =>
      ctx.runQuery(internal.systemAdminInvitation.findPendingGroupInvitation, args),
    revokeGroupInvitation: (args) =>
      systemAdminPendingInvitationRevokeHandler(ctx, {
        groupId: args.groupId as Id<"groups">,
        invitationId: args.invitationId as Id<"groupInvitations">,
        reason: args.reason,
      }),
    enrichList: (args) => ctx.runMutation(internal.systemAdminInvitation.enrichList, args),
  };
}

export function createServiceInvitationFlowDeps(
  ctx: Ctx,
  overrides: Partial<Pick<ServiceInvitationFlowDeps, "clerk">> = {},
): ServiceInvitationFlowDeps {
  return {
    backend: createBackendPort(ctx),
    clerk: overrides.clerk ?? createClerkPort(),
    buildRedirectUrl: buildServiceInvitationRedirectUrl,
    createNonce: () => buildResendNonce(Date.now(), randomUUID()),
    warn: (message, errorName) => console.warn(message, errorName),
  };
}

const statusValidator = v.union(...SERVICE_INVITATION_STATUSES.map((status) => v.literal(status)));

export const systemAdminServiceInvitationList = action({
  args: {
    status: v.optional(statusValidator),
    query: v.optional(v.string()),
    limit: v.number(),
    offset: v.number(),
  },
  returns: v.object({
    totalCount: v.number(),
    items: v.array(
      v.object({
        id: v.string(),
        email: v.string(),
        status: v.string(),
        origin: v.union(...SERVICE_INVITATION_ORIGIN_KINDS.map((kind) => v.literal(kind))),
        groupName: v.union(v.string(), v.null()),
        createdAt: v.number(),
        expiresAt: v.union(v.number(), v.null()),
        emailStatus: v.union(
          v.null(),
          v.object({
            status: transactionalEmailJobStatusValidator,
            errorCode: v.optional(v.string()),
          }),
        ),
        canResend: v.boolean(),
        canRevoke: v.boolean(),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    return await listServiceInvitations(createServiceInvitationFlowDeps(ctx), args);
  },
});

export const systemAdminServiceInvitationSend = action({
  args: {
    email: v.string(),
    reason: v.string(),
    redirectUrl: v.string(),
    sessionToken: v.string(),
  },
  returns: v.union(v.object({ clerkInvitationId: v.string() }), strictReverificationHintValidator),
  handler: async (ctx, args) =>
    await runSystemAdminReverifiedOperation(ctx, args, async (writeArgs) =>
      sendServiceInvitation(createServiceInvitationFlowDeps(ctx), writeArgs),
    ),
});

export const systemAdminServiceInvitationRevoke = action({
  args: { invitationId: v.string(), reason: v.string(), sessionToken: v.string() },
  returns: v.union(v.null(), strictReverificationHintValidator),
  handler: async (ctx, args) =>
    await runSystemAdminReverifiedOperation(ctx, args, async (writeArgs) =>
      revokeServiceInvitation(createServiceInvitationFlowDeps(ctx), writeArgs),
    ),
});

export const systemAdminServiceInvitationResend = action({
  args: {
    invitationId: v.string(),
    reason: v.string(),
    redirectUrl: v.string(),
    sessionToken: v.string(),
  },
  returns: v.union(
    v.object({ clerkInvitationId: v.string(), recreated: v.boolean() }),
    strictReverificationHintValidator,
  ),
  handler: async (ctx, args) =>
    await runSystemAdminReverifiedOperation(ctx, args, async (writeArgs) =>
      resendServiceInvitation(createServiceInvitationFlowDeps(ctx), writeArgs),
    ),
});
