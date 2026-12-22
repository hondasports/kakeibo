import { internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { requireActiveSystemAdminTokenIdentifier } from "./lib/systemAdminAuth";

/** system admin actionの公開入口で、DB読み書き前に権限だけを確認する。 */
export const authorizeSystemAdmin = internalQuery({
  args: {},
  returns: v.object({ tokenIdentifier: v.string() }),
  handler: async (ctx) => {
    const tokenIdentifier = await requireActiveSystemAdminTokenIdentifier(ctx);
    return { tokenIdentifier };
  },
});
