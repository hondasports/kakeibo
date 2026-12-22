/**
 * accountDeletion の Convex エンドポイント層（presentation）。
 * 実体は lib/usecase/accountDeletion + lib/convex/accountDeletion アダプタへ分離済み。
 */
import { v } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAuthenticatedUserId } from "./users/auth";
import {
  createAccountDeletionMutationDeps,
  createAccountDeletionQueryDeps,
} from "../lib/convex/accountDeletion/accountDeletionDeps";
import { createAccountDeletionRequestReader } from "../lib/convex/accountDeletion/convexAccountDeletionRequestStore";
import {
  getAccountDeletionPreview as getAccountDeletionPreviewUsecase,
  getMyAccountDeletionStatus as getMyAccountDeletionStatusUsecase,
} from "../lib/usecase/accountDeletion/queries";
import { requestAccountDeletion as requestAccountDeletionUsecase } from "../lib/usecase/accountDeletion/requestAccountDeletion";
import { retryAccountDeletion as retryAccountDeletionUsecase } from "../lib/usecase/accountDeletion/retryAccountDeletion";
import { resetFailedAccountDeletionPurges as resetFailedAccountDeletionPurgesUsecase } from "../lib/usecase/accountDeletion/resetFailedAccountDeletionPurges";
import { prepareAccountDeletionBatch as prepareAccountDeletionBatchUsecase } from "../lib/usecase/accountDeletion/prepareAccountDeletionBatch";
import { advanceAccountDeletionPurge as advanceAccountDeletionPurgeUsecase } from "../lib/usecase/accountDeletion/advanceAccountDeletionPurge";
import {
  cleanupCompletedAccountDeletionRequests,
  markDeletingIdentity as markDeletingIdentityUsecase,
  markIdentityDeleted as markIdentityDeletedUsecase,
  scheduleAccountDeletionRetry,
} from "../lib/usecase/accountDeletion/requestMutations";
import { recoverStrandedAccountDeletions as recoverStrandedAccountDeletionsUsecase } from "../lib/usecase/accountDeletion/recoverStrandedAccountDeletions";
import { finalizeAccountDeletion as finalizeAccountDeletionUsecase } from "../lib/usecase/accountDeletion/finalizeAccountDeletion";
import { ACCOUNT_DELETION_PURGE_OUTCOMES } from "../lib/domain/accountDeletion/request";

export const getAccountDeletionPreview = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireAuthenticatedUserId(ctx);
    return await getAccountDeletionPreviewUsecase(createAccountDeletionQueryDeps(ctx), userId);
  },
});

export const getMyAccountDeletionStatus = query({
  args: {},
  handler: async (ctx) => {
    // 認証状態の遷移中（退会完了直後など）も呼ばれるため、identity未解決は例外ではなく null を返す。
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    return await getMyAccountDeletionStatusUsecase(
      createAccountDeletionQueryDeps(ctx),
      identity.tokenIdentifier,
    );
  },
});

export const requestAccountDeletion = internalMutation({
  args: {
    confirmationText: v.string(),
    tokenIdentifier: v.string(),
    clerkUserId: v.string(),
  },
  returns: v.id("accountDeletionRequests"),
  handler: async (ctx, args) => {
    const requestId = await requestAccountDeletionUsecase(createAccountDeletionMutationDeps(ctx), {
      confirmationText: args.confirmationText,
      tokenIdentifier: args.tokenIdentifier,
      clerkUserId: args.clerkUserId,
    });
    return requestId as Id<"accountDeletionRequests">;
  },
});

export const retryAccountDeletion = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await requireAuthenticatedUserId(ctx);
    return await retryAccountDeletionUsecase(createAccountDeletionMutationDeps(ctx), {
      userId,
    });
  },
});

export const resetFailedAccountDeletionPurges = internalMutation({
  args: { requestId: v.id("accountDeletionRequests") },
  handler: async (ctx, args) => {
    await resetFailedAccountDeletionPurgesUsecase(createAccountDeletionMutationDeps(ctx), {
      requestId: args.requestId,
    });
  },
});

export const prepareAccountDeletionBatch = internalMutation({
  args: { requestId: v.id("accountDeletionRequests") },
  handler: async (ctx, args) => {
    await prepareAccountDeletionBatchUsecase(createAccountDeletionMutationDeps(ctx), {
      requestId: args.requestId,
    });
  },
});

export const advanceAccountDeletionPurge = internalMutation({
  args: { requestId: v.id("accountDeletionRequests") },
  returns: v.union(...ACCOUNT_DELETION_PURGE_OUTCOMES.map((outcome) => v.literal(outcome))),
  handler: async (ctx, args) =>
    await advanceAccountDeletionPurgeUsecase(createAccountDeletionMutationDeps(ctx), {
      requestId: args.requestId,
    }),
});

export const getRequest = internalQuery({
  args: { requestId: v.id("accountDeletionRequests") },
  handler: async (ctx, args) => await createAccountDeletionRequestReader(ctx).get(args.requestId),
});

export const markDeletingIdentity = internalMutation({
  args: { requestId: v.id("accountDeletionRequests") },
  handler: async (ctx, args) =>
    await markDeletingIdentityUsecase(createAccountDeletionMutationDeps(ctx), {
      requestId: args.requestId,
    }),
});

export const markIdentityDeleted = internalMutation({
  args: { requestId: v.id("accountDeletionRequests") },
  handler: async (ctx, args) =>
    await markIdentityDeletedUsecase(createAccountDeletionMutationDeps(ctx), {
      requestId: args.requestId,
    }),
});

export const scheduleRetry = internalMutation({
  args: {
    requestId: v.id("accountDeletionRequests"),
    code: v.string(),
    message: v.string(),
    finalization: v.boolean(),
  },
  handler: async (ctx, args) => {
    await scheduleAccountDeletionRetry(createAccountDeletionMutationDeps(ctx), {
      requestId: args.requestId,
      code: args.code,
      message: args.message,
      finalization: args.finalization,
    });
  },
});

export const finalizeAccountDeletion = internalMutation({
  args: { requestId: v.id("accountDeletionRequests") },
  handler: async (ctx, args) => {
    await finalizeAccountDeletionUsecase(createAccountDeletionMutationDeps(ctx), {
      requestId: args.requestId,
    });
  },
});

export const cleanupCompletedRequests = internalMutation({
  args: {},
  handler: async (ctx) => {
    await cleanupCompletedAccountDeletionRequests(createAccountDeletionMutationDeps(ctx));
  },
});

/** Clerk 削除済みで failed になった退会リクエストを cron から自動復旧する（本人は再試行できないため）。 */
export const recoverStrandedRequests = internalMutation({
  args: {},
  handler: async (ctx) => {
    await recoverStrandedAccountDeletionsUsecase(createAccountDeletionMutationDeps(ctx));
  },
});
