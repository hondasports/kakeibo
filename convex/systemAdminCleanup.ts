import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { createSystemAdminCleanupDeps } from "../lib/convex/systemAdmin/systemAdminCleanupDeps";
import { cleanupOldSystemAdminRecords } from "../lib/usecase/systemAdmin/cleanupOldRecords";

export const cleanupOldRecords = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await cleanupOldSystemAdminRecords(createSystemAdminCleanupDeps(ctx));
    return null;
  },
});
