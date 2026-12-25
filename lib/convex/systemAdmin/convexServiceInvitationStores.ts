/**
 * システム招待の一覧表示に使う読み取りポートの Convex 実装。
 */
import type { Doc } from "../../../convex/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../../convex/_generated/server";
import { INVITATION_EMAIL_TYPES } from "../../domain/email/model";
import { SERVICE_INVITATION_REVOCATION_OPERATION_TYPE } from "../../domain/systemAdmin/serviceInvitation";
import {
  createInvitationOpenEmailJobCanceller as createSharedInvitationOpenEmailJobCanceller,
  readInvitationEmailJobs,
} from "../email/invitationEmailJobs";

/**
 * 招待IDに紐づく最新の送信ジョブ（初回・再送を含む）の状況を返す。
 * 最新は mutation で採番した `invitationJobSequence` の最大で決める（同じ招待内のコミット順）。
 * 既存データなど sequence が無いジョブ同士は `_creationTime` で比べる。キーの並びや nonce の生成順には頼らない。
 */
export function createInvitationEmailStatusReader(ctx: Pick<QueryCtx, "db">) {
  return {
    async findLatest(clerkInvitationId: string) {
      // Clerk invitation IDは種別ごとに一意なので、まずシステム招待のキーだけを読み、
      // 無いときだけグループ招待のキーを読む。Dashboard作成などジョブが無い招待では2回読む。
      for (const type of INVITATION_EMAIL_TYPES) {
        const jobs = await readInvitationEmailJobs(ctx, clerkInvitationId, type);
        if (jobs.length === 0) continue;
        const latest = jobs.reduce<Doc<"transactionalEmailJobs"> | null>((best, job) => {
          if (best === null) return job;
          const jobSequence = job.invitationJobSequence ?? -1;
          const bestSequence = best.invitationJobSequence ?? -1;
          if (jobSequence !== bestSequence) return jobSequence > bestSequence ? job : best;
          return job._creationTime > best._creationTime ? job : best;
        }, null);
        if (latest === null) continue;
        return {
          status: latest.status,
          ...(latest.errorCode === undefined ? {} : { errorCode: latest.errorCode }),
          updatedAt: latest.updatedAt,
        };
      }
      return null;
    },
  };
}

/**
 * 取り消した招待の、まだ送られていない送信ジョブを終了（suppressed）させ、招待URLを消す。
 * 実装はグループ招待と共通の lib/convex/email/invitationEmailJobs に置く。
 */
export function createInvitationOpenEmailJobCanceller(ctx: Pick<MutationCtx, "db">) {
  return createSharedInvitationOpenEmailJobCanceller(ctx, "service_invitation");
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
          q
            .eq("clerkInvitationId", clerkInvitationId)
            .eq("type", SERVICE_INVITATION_REVOCATION_OPERATION_TYPE),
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
        type: SERVICE_INVITATION_REVOCATION_OPERATION_TYPE,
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
