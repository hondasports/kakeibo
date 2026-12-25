import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { createSystemAdminQueryDeps } from "../../lib/convex/systemAdmin/systemAdminDeps";
import { requireSystemAdminActor } from "../../lib/usecase/systemAdmin/actor";

export async function requireSystemAdminTokenIdentifier(
  ctx: Pick<QueryCtx, "auth"> | Pick<MutationCtx, "auth">,
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("システム管理者権限が必要です");
  return identity.tokenIdentifier;
}

/** 認証済み主体がactiveなシステム管理者であることを確認し、tokenIdentifierを返す。 */
export async function requireActiveSystemAdminTokenIdentifier(ctx: Pick<QueryCtx, "auth" | "db">) {
  const tokenIdentifier = await requireSystemAdminTokenIdentifier(ctx);
  await requireSystemAdminActor(createSystemAdminQueryDeps(ctx), tokenIdentifier);
  return tokenIdentifier;
}
