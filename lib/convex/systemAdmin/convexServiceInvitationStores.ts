/**
 * システム招待の一覧表示に使う読み取りポートの Convex 実装。
 */
import type { Doc } from "../../../convex/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../../convex/_generated/server";
import { redactInvitationPayloadJson } from "../../domain/email/rules";
import { invitationEmailJobKeyPrefix } from "../../domain/systemAdmin/serviceInvitation";

/** 招待IDのキーだけを前方一致で読むための範囲（「:」の次の文字「;」を上端にする）。 */
function invitationJobKeyRange(clerkInvitationId: string) {
  const prefix = invitationEmailJobKeyPrefix(clerkInvitationId);
  return { gte: prefix, lt: `${prefix.slice(0, -1)};` };
}

/**
 * 招待IDに紐づく最新の送信ジョブ（初回・再送を含む）の状況を返す。
 * キーは `initial` < `resend:<固定長の時刻>-<uuid>` の順に並ぶので、降順の先頭が最新（buildResendNonce）。
 */
export function createInvitationEmailStatusReader(ctx: Pick<QueryCtx, "db">) {
  return {
    async findLatest(clerkInvitationId: string) {
      const range = invitationJobKeyRange(clerkInvitationId);
      const latest = await ctx.db
        .query("transactionalEmailJobs")
        .withIndex("by_business_dedupe_key", (q) =>
          q.gte("businessDedupeKey", range.gte).lt("businessDedupeKey", range.lt),
        )
        .order("desc")
        .first();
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

const OPEN_JOB_STATUSES = new Set<Doc<"transactionalEmailJobs">["status"]>([
  "queued",
  "processing",
  "retrying",
]);
const MAX_JOBS_PER_INVITATION = 200;

/**
 * 取り消した招待の、まだ送られていない送信ジョブを終了（suppressed）させ、招待URLを消す。
 * 再試行待ちのジョブが、取り消し後に無効なリンクを送らないようにする。
 */
export function createInvitationOpenEmailJobCanceller(ctx: Pick<MutationCtx, "db">) {
  return {
    async cancelOpen(clerkInvitationId: string, now: number) {
      const range = invitationJobKeyRange(clerkInvitationId);
      const jobs = await ctx.db
        .query("transactionalEmailJobs")
        .withIndex("by_business_dedupe_key", (q) =>
          q.gte("businessDedupeKey", range.gte).lt("businessDedupeKey", range.lt),
        )
        .take(MAX_JOBS_PER_INVITATION);
      let cancelled = 0;
      for (const job of jobs) {
        if (!OPEN_JOB_STATUSES.has(job.status)) continue;
        await ctx.db.patch(job._id, {
          status: "suppressed",
          errorCode: "invitation_revoked",
          errorMessage: "invitation revoked before delivery",
          nextRetryAt: undefined,
          payloadJson: redactInvitationPayloadJson(job.payloadJson),
          updatedAt: now,
        });
        cancelled += 1;
      }
      return cancelled;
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
