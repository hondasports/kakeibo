import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";

export async function requireSystemAdminTokenIdentifier(
  ctx: Pick<QueryCtx, "auth"> | Pick<MutationCtx, "auth">,
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("システム管理者権限が必要です");
  return identity.tokenIdentifier;
}
