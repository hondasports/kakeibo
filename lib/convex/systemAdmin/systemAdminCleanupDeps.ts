/**
 * システム管理の記録の保持期限 cleanup の Convex 実装。
 */
import { internal } from "../../../convex/_generated/api";
import type { MutationCtx } from "../../../convex/_generated/server";

export function createSystemAdminCleanupDeps(ctx: Pick<MutationCtx, "db" | "scheduler">) {
  return {
    async deleteNotificationsBefore(cutoff: number, limit: number) {
      const docs = await ctx.db
        .query("systemAdminNotifications")
        .withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoff))
        .take(limit);
      for (const doc of docs) await ctx.db.delete(doc._id);
      return docs.length;
    },
    async deleteRevocationsCompletedBefore(cutoff: number, limit: number) {
      const docs = await ctx.db
        .query("systemAdminInvitationOperations")
        .withIndex("by_status_and_updated_at", (q) =>
          q.eq("status", "completed").lt("updatedAt", cutoff),
        )
        .take(limit);
      for (const doc of docs) await ctx.db.delete(doc._id);
      return docs.length;
    },
    async scheduleContinuation() {
      await ctx.scheduler.runAfter(0, internal.systemAdminCleanup.cleanupOldRecords, {});
    },
  };
}
