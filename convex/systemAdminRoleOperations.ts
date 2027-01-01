import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { requireSystemAdminTokenIdentifier } from "./lib/systemAdminAuth";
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
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
    return await systemAdminRoleOperationUsecase(createSystemAdminMutationDeps(ctx), {
      tokenIdentifier,
      operation: args.operation,
      groupId: args.groupId,
      targetUserId: args.targetUserId,
      sourceOwnerUserId: args.sourceOwnerUserId,
      newRole: args.newRole,
      reason: args.reason,
    });
  },
});
