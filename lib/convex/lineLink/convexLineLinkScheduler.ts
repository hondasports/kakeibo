import type { MutationCtx } from "../../../convex/_generated/server";
import type { Id } from "../../../convex/_generated/dataModel";
import { internal } from "../../../convex/_generated/api";
import type { LineLinkScheduler } from "../../domain/lineLink/scheduler";

export function createLineLinkScheduler(ctx: Pick<MutationCtx, "scheduler">): LineLinkScheduler {
  return {
    async scheduleRequestExpiration(expiresAt, requestId) {
      await ctx.scheduler.runAt(expiresAt + 1_000, internal.lineLink.internal.expireRequest, {
        requestId: requestId as Id<"lineLinkRequests">,
      });
    },
  };
}
