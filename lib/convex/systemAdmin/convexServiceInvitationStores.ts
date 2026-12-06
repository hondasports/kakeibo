/**
 * システム招待の一覧表示に使う読み取りポートの Convex 実装。
 */
import type { Doc } from "../../../convex/_generated/dataModel";
import type { QueryCtx } from "../../../convex/_generated/server";
import { invitationEmailJobKeyPrefix } from "../../domain/systemAdmin/serviceInvitation";

/** 招待IDに紐づく最新の送信ジョブ（初回・再送を含む）の状況を返す。 */
export function createInvitationEmailStatusReader(ctx: Pick<QueryCtx, "db">) {
  return {
    async findLatest(clerkInvitationId: string) {
      const prefix = invitationEmailJobKeyPrefix(clerkInvitationId);
      // 「:」の次の文字（「;」）を上端にして、同じ招待IDの初回・再送のキーだけを前方一致で読む。
      const jobs: Doc<"transactionalEmailJobs">[] = await ctx.db
        .query("transactionalEmailJobs")
        .withIndex("by_business_dedupe_key", (q) =>
          q.gte("businessDedupeKey", prefix).lt("businessDedupeKey", `${prefix.slice(0, -1)};`),
        )
        .take(50);
      const latest = jobs.reduce<Doc<"transactionalEmailJobs"> | null>(
        (best, job) => (best === null || job.createdAt > best.createdAt ? job : best),
        null,
      );
      return latest === null
        ? null
        : {
            status: latest.status,
            ...(latest.errorCode === undefined ? {} : { errorCode: latest.errorCode }),
            updatedAt: latest.updatedAt,
          };
    },
  };
}

/** 招待のメタデータ由来の（信頼できない）グループIDから、グループ名を引く。 */
export function createGroupNameReader(ctx: Pick<QueryCtx, "db">) {
  return {
    async findName(groupId: string) {
      const id = ctx.db.normalizeId("groups", groupId);
      if (id === null) return null;
      const group = await ctx.db.get(id);
      return group === null ? null : group.name;
    },
  };
}
