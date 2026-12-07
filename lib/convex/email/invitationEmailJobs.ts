/**
 * 招待メール送信ジョブの Convex 実装（システム招待・グループ招待共通）。
 */
import type { Doc } from "../../../convex/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../../convex/_generated/server";
import type { InvitationEmailType } from "../../domain/email/model";
import {
  MAX_INVITATION_EMAIL_JOBS,
  invitationEmailJobKeyPrefix,
} from "../../domain/email/invitationJobs";
import { redactInvitationPayloadJson } from "../../domain/email/rules";

/** 招待IDのキーだけを前方一致で読むための範囲（「:」の次の文字「;」を上端にする）。 */
function invitationJobKeyRange(clerkInvitationId: string, type: InvitationEmailType) {
  const prefix = invitationEmailJobKeyPrefix(clerkInvitationId, type);
  return { gte: prefix, lt: `${prefix.slice(0, -1)};` };
}

/** 招待IDに紐づく送信ジョブを、上限（MAX_INVITATION_EMAIL_JOBS）+1件まで読む。 */
export async function readInvitationEmailJobs(
  ctx: Pick<QueryCtx, "db">,
  clerkInvitationId: string,
  type: InvitationEmailType,
): Promise<Doc<"transactionalEmailJobs">[]> {
  const range = invitationJobKeyRange(clerkInvitationId, type);
  return await ctx.db
    .query("transactionalEmailJobs")
    .withIndex("by_business_dedupe_key", (q) =>
      q.gte("businessDedupeKey", range.gte).lt("businessDedupeKey", range.lt),
    )
    .take(MAX_INVITATION_EMAIL_JOBS + 1);
}

const OPEN_JOB_STATUSES = new Set<Doc<"transactionalEmailJobs">["status"]>(["queued", "retrying"]);

/**
 * 取り消した招待の、まだ送られていない送信ジョブを終了（suppressed）させ、招待URLを消す。
 * 再試行待ちのジョブが、取り消し後に無効なリンクを送らないようにする。
 */
export function createInvitationOpenEmailJobCanceller(
  ctx: Pick<MutationCtx, "db">,
  type: InvitationEmailType = "service_invitation",
) {
  return {
    /** 送信ジョブ（初回 + 再送）の件数。上限の判定に使うので、上限+1件まで数える。 */
    async count(clerkInvitationId: string) {
      return (await readInvitationEmailJobs(ctx, clerkInvitationId, type)).length;
    },
    /** 同じ招待内でコミット順を表す sequence を採番する。counterとジョブ作成は同じmutationで確定する。 */
    async nextSequence(clerkInvitationId: string, now: number) {
      const counter = await ctx.db
        .query("systemAdminInvitationEmailJobCounters")
        .withIndex("by_clerk_invitation_id", (q) => q.eq("clerkInvitationId", clerkInvitationId))
        .unique();
      if (!counter) {
        await ctx.db.insert("systemAdminInvitationEmailJobCounters", {
          clerkInvitationId,
          nextSequence: 2,
          updatedAt: now,
        });
        return 1;
      }
      const sequence = counter.nextSequence;
      await ctx.db.patch(counter._id, { nextSequence: sequence + 1, updatedAt: now });
      return sequence;
    },
    async cancelOpen(clerkInvitationId: string, now: number) {
      const jobs = await readInvitationEmailJobs(ctx, clerkInvitationId, type);
      let cancelled = 0;
      for (const job of jobs) {
        if (job.status === "processing") {
          // 送信開始済みの状態は変えないが、再試行を止める印とURL消去は残す。
          await ctx.db.patch(job._id, {
            cancelRequestedAt: now,
            payloadJson: redactInvitationPayloadJson(job.payloadJson),
          });
          continue;
        }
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
