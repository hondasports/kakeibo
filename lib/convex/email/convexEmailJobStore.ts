import type { Doc, Id } from "../../../convex/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../../convex/_generated/server";
import type { TransactionalEmailJobRecord } from "../../domain/email/records";
import type {
  MarkJobRetryingFields,
  MarkJobSentFields,
  MarkJobTerminalFields,
  TransactionalEmailJobReader,
  TransactionalEmailJobStore,
  UpdateJobStatusFromWebhookFields,
} from "../../domain/email/store";
import {
  isEmailJobRetryDue,
  isTerminalEmailJobStatus,
  type NewTransactionalEmailJobFields,
  type TerminalEmailJobStatus,
} from "../../domain/email/rules";

export const getEmailJobDocument = (ctx: Pick<QueryCtx, "db">, id: Id<"transactionalEmailJobs">) =>
  ctx.db.get(id);

export const findEmailJobDocByProviderMessageId = (
  ctx: Pick<QueryCtx, "db">,
  providerMessageId: string,
) =>
  ctx.db
    .query("transactionalEmailJobs")
    .withIndex("by_provider_message_id", (q) => q.eq("providerMessageId", providerMessageId))
    .unique();

export function toEmailJobRecord(doc: Doc<"transactionalEmailJobs">): TransactionalEmailJobRecord {
  return {
    id: doc._id,
    creationTime: doc._creationTime,
    templateType: doc.templateType,
    payloadJson: doc.payloadJson,
    recipientEmail: doc.recipientEmail,
    normalizedRecipientEmail: doc.normalizedRecipientEmail,
    subject: doc.subject,
    ...(doc.businessDedupeKey === undefined ? {} : { businessDedupeKey: doc.businessDedupeKey }),
    ...(doc.invitationJobSequence === undefined
      ? {}
      : { invitationJobSequence: doc.invitationJobSequence }),
    ...(doc.cancelRequestedAt === undefined ? {} : { cancelRequestedAt: doc.cancelRequestedAt }),
    ...(doc.recipientUserId === undefined ? {} : { recipientUserId: doc.recipientUserId }),
    ...(doc.html === undefined ? {} : { html: doc.html }),
    ...(doc.text === undefined ? {} : { text: doc.text }),
    provider: doc.provider,
    status: doc.status,
    ...(doc.providerMessageId === undefined ? {} : { providerMessageId: doc.providerMessageId }),
    ...(doc.lastProviderEventAt === undefined
      ? {}
      : { lastProviderEventAt: doc.lastProviderEventAt }),
    ...(doc.lastVerifiedProviderEventAt === undefined
      ? {}
      : { lastVerifiedProviderEventAt: doc.lastVerifiedProviderEventAt }),
    attemptCount: doc.attemptCount,
    maxAttempts: doc.maxAttempts,
    ...(doc.nextRetryAt === undefined ? {} : { nextRetryAt: doc.nextRetryAt }),
    ...(doc.errorMessage === undefined ? {} : { errorMessage: doc.errorMessage }),
    ...(doc.errorCode === undefined ? {} : { errorCode: doc.errorCode }),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function createEmailJobReader(ctx: Pick<QueryCtx, "db">): TransactionalEmailJobReader {
  return {
    async getJob(jobId) {
      const doc = await ctx.db.get(jobId as Id<"transactionalEmailJobs">);
      return doc ? toEmailJobRecord(doc) : null;
    },
    async findJobByBusinessDedupeKey(key) {
      const doc = await ctx.db
        .query("transactionalEmailJobs")
        .withIndex("by_business_dedupe_key", (q) => q.eq("businessDedupeKey", key))
        .unique();
      return doc ? toEmailJobRecord(doc) : null;
    },
    async findJobByProviderMessageId(providerMessageId) {
      const doc = await ctx.db
        .query("transactionalEmailJobs")
        .withIndex("by_provider_message_id", (q) => q.eq("providerMessageId", providerMessageId))
        .unique();
      return doc ? toEmailJobRecord(doc) : null;
    },
    async listJobsByNormalizedRecipient(normalizedEmail) {
      const docs = await ctx.db
        .query("transactionalEmailJobs")
        .withIndex("by_normalized_recipient_email", (q) =>
          q.eq("normalizedRecipientEmail", normalizedEmail),
        )
        .collect();
      return docs.map(toEmailJobRecord);
    },
    async listTerminalJobsUpdatedBefore(status: TerminalEmailJobStatus, cutoff, limit) {
      const docs = await ctx.db
        .query("transactionalEmailJobs")
        .withIndex("by_status_and_updated_at", (q) =>
          q.eq("status", status).lt("updatedAt", cutoff),
        )
        .take(limit);
      return docs.map(toEmailJobRecord);
    },
  };
}

export function createEmailJobStore(ctx: Pick<MutationCtx, "db">): TransactionalEmailJobStore {
  return {
    ...createEmailJobReader(ctx),
    async insertJob(fields: NewTransactionalEmailJobFields) {
      return await ctx.db.insert("transactionalEmailJobs", fields);
    },
    async claimJobForSend(args: { jobId: string; updatedAt: number; staleBefore: number }) {
      const job = await ctx.db.get(args.jobId as Id<"transactionalEmailJobs">);
      if (!job) return null;
      if (job.cancelRequestedAt !== undefined) {
        await ctx.db.patch(job._id, {
          status: "suppressed",
          errorMessage: "invitation revoked before delivery",
          errorCode: "invitation_revoked",
          nextRetryAt: undefined,
          updatedAt: args.updatedAt,
        });
        return null;
      }
      const claimableStatus =
        job.status === "queued" ||
        (job.status === "retrying" && isEmailJobRetryDue(job, args.updatedAt)) ||
        (job.status === "processing" && job.updatedAt <= args.staleBefore);
      if (!claimableStatus) return null;
      await ctx.db.patch(job._id, { status: "processing", updatedAt: args.updatedAt });
      return toEmailJobRecord({ ...job, status: "processing", updatedAt: args.updatedAt });
    },
    async markJobSent(args: MarkJobSentFields) {
      const job = await ctx.db.get(args.jobId as Id<"transactionalEmailJobs">);
      if (job?.providerMessageId === args.providerMessageId) return;
      if (job && isTerminalEmailJobStatus(job.status)) {
        // 送信中に取り消しなどで終了させられたジョブ。状態は上書きしないが、Resendへ渡したmessage IDは
        // webhookの突き合わせに要るので記録し、招待URLの消去も行う。
        await ctx.db.patch(job._id, {
          ...(job.providerMessageId === undefined
            ? { providerMessageId: args.providerMessageId }
            : {}),
          ...(args.payloadJson === undefined ? {} : { payloadJson: args.payloadJson }),
        });
        return;
      }
      await ctx.db.patch(args.jobId as Id<"transactionalEmailJobs">, {
        providerMessageId: args.providerMessageId,
        status: args.status,
        html: args.html,
        text: args.text,
        ...(args.payloadJson === undefined ? {} : { payloadJson: args.payloadJson }),
        updatedAt: args.updatedAt,
        nextRetryAt: undefined,
        errorMessage: undefined,
        errorCode: undefined,
      });
    },
    async markJobRetrying(args: MarkJobRetryingFields) {
      const job = await ctx.db.get(args.jobId as Id<"transactionalEmailJobs">);
      // 終了済み（取り消しで suppressed になった等）のジョブを、再試行待ちへ戻さない。
      if (job && isTerminalEmailJobStatus(job.status)) return;
      // 送信中に招待が取り消されていたら、今回の送信失敗を再試行へつながない。
      if (job?.cancelRequestedAt !== undefined) {
        await ctx.db.patch(job._id, {
          status: "suppressed",
          errorMessage: "invitation revoked before delivery",
          errorCode: "invitation_revoked",
          nextRetryAt: undefined,
          updatedAt: args.updatedAt,
        });
        return;
      }
      await ctx.db.patch(args.jobId as Id<"transactionalEmailJobs">, {
        status: args.status,
        attemptCount: args.attemptCount,
        nextRetryAt: args.nextRetryAt,
        errorMessage: args.errorMessage,
        errorCode: args.errorCode,
        updatedAt: args.updatedAt,
      });
    },
    async markJobTerminal(args: MarkJobTerminalFields) {
      const job = await ctx.db.get(args.jobId as Id<"transactionalEmailJobs">);
      if (job && isTerminalEmailJobStatus(job.status)) {
        // 終了済みの状態・理由は上書きしない。招待URLの消去だけ行う。
        if (args.payloadJson !== undefined)
          await ctx.db.patch(job._id, { payloadJson: args.payloadJson });
        return;
      }
      await ctx.db.patch(args.jobId as Id<"transactionalEmailJobs">, {
        status: args.status,
        errorMessage: args.errorMessage,
        errorCode: args.errorCode,
        ...(args.payloadJson === undefined ? {} : { payloadJson: args.payloadJson }),
        nextRetryAt: undefined,
        updatedAt: args.updatedAt,
      });
    },
    async updateJobStatusFromWebhook(args: UpdateJobStatusFromWebhookFields) {
      await ctx.db.patch(args.jobId as Id<"transactionalEmailJobs">, {
        status: args.status,
        lastProviderEventAt: args.lastProviderEventAt,
        ...(args.lastVerifiedProviderEventAt === undefined
          ? {}
          : { lastVerifiedProviderEventAt: args.lastVerifiedProviderEventAt }),
        updatedAt: args.updatedAt,
      });
    },
    async deleteJob(id) {
      await ctx.db.delete(id as Id<"transactionalEmailJobs">);
    },
  };
}
