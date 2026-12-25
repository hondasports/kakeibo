import { ConvexError } from "convex/values";
import type { QueryCtx } from "../_generated/server";

type AuthContext = Pick<QueryCtx, "auth">;

export async function requireAuthenticatedUserId(ctx: AuthContext) {
  const identity = await ctx.auth.getUserIdentity();

  if (identity === null) {
    throw new ConvexError("Not authenticated");
  }

  return identity.tokenIdentifier;
}
