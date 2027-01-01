import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { requireSystemAdminTokenIdentifier } from "./lib/systemAdminAuth";
import { createSystemAdminMutationDeps } from "../lib/convex/systemAdmin/systemAdminDeps";
import { recoverOwnerlessGroup as recoverOwnerlessGroupUsecase } from "../lib/usecase/systemAdmin";

export const recoverOwnerlessGroup = internalMutation({
  args: {
    groupId: v.id("groups"),
    targetUserId: v.id("users"),
    reason: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
    return await recoverOwnerlessGroupUsecase(createSystemAdminMutationDeps(ctx), {
      tokenIdentifier,
      ...args,
    });
  },
});
