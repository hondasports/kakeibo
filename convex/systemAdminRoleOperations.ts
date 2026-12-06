import { ConvexError, v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { createSystemAdminMutationDeps } from "../lib/convex/systemAdmin/systemAdminDeps";
import { systemAdminRoleOperation as systemAdminRoleOperationUsecase } from "../lib/usecase/systemAdmin";
import { groupRoleValidator } from "./groups/validators";

import { systemAdminRoleOperationValidator as operationValidator } from "../lib/convex/systemAdmin/validators";

export const systemAdminRoleOperation = internalMutation({
  args: {
    operation: operationValidator,
    groupId: v.id("groups"),
    targetUserId: v.id("users"),
    sourceOwnerUserId: v.optional(v.id("users")),
    newRole: v.optional(groupRoleValidator),
    reason: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("システム管理者権限が必要です");
    return await systemAdminRoleOperationUsecase(createSystemAdminMutationDeps(ctx), {
      tokenIdentifier: identity.tokenIdentifier,
      operation: args.operation,
      groupId: args.groupId,
      targetUserId: args.targetUserId,
      sourceOwnerUserId: args.sourceOwnerUserId,
      newRole: args.newRole,
      reason: args.reason,
    });
  },
});
