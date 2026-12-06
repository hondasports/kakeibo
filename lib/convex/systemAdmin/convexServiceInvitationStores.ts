/**
 * システム招待の一覧表示に使う読み取りポートの Convex 実装。
 */
import type { Doc } from "../../../convex/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../../convex/_generated/server";
import { redactInvitationPayloadJson } from "../../domain/email/rules";
import {
  MAX_INVITATION_EMAIL_JOBS,
  invitationEmailJobKeyPrefix,
} from "../../domain/systemAdmin/serviceInvitation";

/** 招待IDのキーだけを前方一致で読むための範囲（「:」の次の文字「;」を上端にする）。 */
function invitationJobKeyRange(clerkInvitationId: string) {
  const prefix = invitationEmailJobKeyPrefix(clerkInvitationId);
  return { gte: prefix, lt: `${prefix.slice(0, -1)};` };
}

/** 招待IDに紐づく送信ジョブを、上限（MAX_INVITATION_EMAIL_JOBS）+1件まで読む。 */
async function readInvitationJobs(
  ctx: Pick<QueryCtx, "db">,
  clerkInvitationId: string,
): Promise<Doc<"transactionalEmailJobs">[]> {
  const range = invitationJobKeyRange(clerkInvitationId);
  return await ctx.db
    .query("transactionalEmailJobs")
    .withIndex("by_business_dedupe_key", (q) =>
      q.gte("businessDedupeKey", range.gte).lt("businessDedupeKey", range.lt),
    )
    .take(MAX_INVITATION_EMAIL_JOBS + 1);
}

/**
 * 招待IDに紐づく最新の送信ジョブ（初回・再送を含む）の状況を返す。
 * 最新は mutation で採番した `invitationJobSequence` の最大で決める（同じ招待内のコミット順）。
 * 既存データなど sequence が無いジョブ同士は `_creationTime` で比べる。キーの並びや nonce の生成順には頼らない。
 */
export function createInvitationEmailStatusReader(ctx: Pick<QueryCtx, "db">) {
  return {
    async findLatest(clerkInvitationId: string) {
      const jobs = await readInvitationJobs(ctx, clerkInvitationId);
      const latest = jobs.reduce<Doc<"transactionalEmailJobs"> | null>((best, job) => {
        if (best === null) return job;
        const jobSequence = job.invitationJobSequence ?? -1;
        const bestSequence = best.invitationJobSequence ?? -1;
        if (jobSequence !== bestSequence) return jobSequence > bestSequence ? job : best;
        return job._creationTime > best._creationTime ? job : best;
      }, null);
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

const OPEN_JOB_STATUSES = new Set<Doc<"transactionalEmailJobs">["status"]>(["queued", "retrying"]);

/**
 * 取り消した招待の、まだ送られていない送信ジョブを終了（suppressed）させ、招待URLを消す。
 * 再試行待ちのジョブが、取り消し後に無効なリンクを送らないようにする。
 */
export function createInvitationOpenEmailJobCanceller(ctx: Pick<MutationCtx, "db">) {
  return {
    /** 送信ジョブ（初回 + 再送）の件数。上限の判定に使うので、上限+1件まで数える。 */
    async count(clerkInvitationId: string) {
      return (await readInvitationJobs(ctx, clerkInvitationId)).length;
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
      const jobs = await readInvitationJobs(ctx, clerkInvitationId);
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

type InvitationRevocationOperationDoc = Doc<"systemAdminInvitationOperations">;

function toRevocationOperation(doc: InvitationRevocationOperationDoc) {
  return {
    operationId: doc.operationId,
    type: doc.type,
    clerkInvitationId: doc.clerkInvitationId,
    email: doc.email,
    actorUserId: doc.actorUserId,
    reason: doc.reason,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * Clerkへの取り消し要求とConvexの確定の間を回復できるようにする操作記録。
 * 招待そのものの台帳ではなく、取り消し操作の開始/完了だけを持つ。
 */
export function createServiceInvitationOperationStore(ctx: Pick<MutationCtx, "db">) {
  return {
    async findLatestRevocation(clerkInvitationId: string) {
      const docs = await ctx.db
        .query("systemAdminInvitationOperations")
        .withIndex("by_clerk_invitation_id_and_type", (q) =>
          q.eq("clerkInvitationId", clerkInvitationId).eq("type", "revoke"),
        )
        .take(10);
      const latest = docs.reduce<InvitationRevocationOperationDoc | null>(
        (best, doc) => (best === null || doc.createdAt > best.createdAt ? doc : best),
        null,
      );
      return latest ? toRevocationOperation(latest) : null;
    },
    async findByOperationId(operationId: string) {
      const doc = await ctx.db
        .query("systemAdminInvitationOperations")
        .withIndex("by_operation_id", (q) => q.eq("operationId", operationId))
        .unique();
      return doc ? toRevocationOperation(doc) : null;
    },
    async insertStarted(args: {
      operationId: string;
      clerkInvitationId: string;
      email: string;
      actorUserId: string;
      reason: string;
      now: number;
    }) {
      const id = await ctx.db.insert("systemAdminInvitationOperations", {
        operationId: args.operationId,
        type: "revoke",
        clerkInvitationId: args.clerkInvitationId,
        email: args.email,
        actorUserId: args.actorUserId as never,
        reason: args.reason,
        status: "started",
        createdAt: args.now,
        updatedAt: args.now,
      });
      const doc = await ctx.db.get(id);
      if (!doc) throw new Error("inserted operation not found");
      return toRevocationOperation(doc);
    },
    async markCompleted(operationId: string, now: number) {
      const doc = await ctx.db
        .query("systemAdminInvitationOperations")
        .withIndex("by_operation_id", (q) => q.eq("operationId", operationId))
        .unique();
      if (!doc) return null;
      if (doc.status !== "completed") {
        await ctx.db.patch(doc._id, { status: "completed", updatedAt: now });
      }
      return toRevocationOperation({ ...doc, status: "completed", updatedAt: now });
    },
  };
}
