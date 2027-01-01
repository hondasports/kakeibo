import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { requireSystemAdminTokenIdentifier } from "./lib/systemAdminAuth";
import { createSystemAdminMutationDeps } from "../lib/convex/systemAdmin/systemAdminDeps";
import { systemAdminMembershipOperationValidator } from "../lib/convex/systemAdmin/validators";
import { systemAdminMembershipOperation as systemAdminMembershipOperationUsecase } from "../lib/usecase/systemAdmin";

const resultValidator = v.object({
  operation: systemAdminMembershipOperationValidator,
  status: v.literal("success"),
});

export const systemAdminMembershipOperation = internalMutation({
  args: {
    targetUserId: v.id("users"),
    operation: systemAdminMembershipOperationValidator,
    sourceGroupId: v.optional(v.id("groups")),
    targetGroupId: v.optional(v.id("groups")),
    reason: v.string(),
  },
  returns: resultValidator,
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
    return await systemAdminMembershipOperationUsecase(createSystemAdminMutationDeps(ctx), {
      tokenIdentifier,
      targetUserId: args.targetUserId,
      operation: args.operation,
      sourceGroupId: args.sourceGroupId,
      targetGroupId: args.targetGroupId,
      reason: args.reason,
    });
  },
});
