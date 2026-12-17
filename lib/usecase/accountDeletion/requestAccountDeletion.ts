/**
 * 退会リクエスト開始ユースケース（mutation）。
 * 確認文言・ユーザー存在・進行中ガード・ブロッキンググループ判定を行い、
 * リクエスト作成→孤立membership回収→activeGroup解除→準備バッチをスケジュールする。
 */
import { ConvexError } from "convex/values";
import { isValidAccountDeletionConfirmation } from "../../domain/accountDeletion/confirmation";
import { DEFAULT_MAX_RETRY_ATTEMPTS } from "../../domain/common/retry";
import { ACCOUNT_DELETION_GROUP_MEMBERSHIP_INVARIANT_MESSAGE } from "../../domain/accountDeletion/classification";
import type { AccountDeletionMutationDeps } from "./deps";
import {
  assertAccountDeletionNotInProgress,
  deleteOrphanedGroupMemberships,
  isBlockedByActiveSystemAdmin,
  loadAccountDeletionClassification,
} from "./classification";

type RequestAccountDeletionDeps = Pick<
  AccountDeletionMutationDeps,
  "requests" | "memberships" | "groups" | "users" | "systemAdmins" | "scheduler"
>;

/** グループ分類を読み込み、membership不変条件の違反だけConvexErrorへ変換する。 */
async function loadClassificationOrThrow(
  deps: RequestAccountDeletionDeps,
  tokenIdentifier: string,
) {
  try {
    return await loadAccountDeletionClassification(deps, tokenIdentifier);
  } catch (error) {
    if (
      !(error instanceof Error) ||
      error.message !== ACCOUNT_DELETION_GROUP_MEMBERSHIP_INVARIANT_MESSAGE
    )
      throw error;
    throw new ConvexError({ code: "GROUP_MEMBERSHIP_INVARIANT" });
  }
}

/** 退会リクエストのinsert引数を組み立てる。 */
function buildAccountDeletionRequestInsert(
  args: { tokenIdentifier: string; clerkUserId: string },
  user: { email?: string | null },
  classification: { groupsToLeave: unknown[]; groupsToDelete: unknown[] },
  now: number,
) {
  return {
    userId: args.tokenIdentifier,
    clerkUserId: args.clerkUserId,
    ...(user.email ? { recipientEmailSnapshot: user.email } : {}),
    status: "preparing_groups" as const,
    leftGroupCount: classification.groupsToLeave.length,
    deletedGroupCount: classification.groupsToDelete.length,
    attemptCount: 0,
    maxAttempts: DEFAULT_MAX_RETRY_ATTEMPTS,
    createdAt: now,
    updatedAt: now,
  };
}

export async function requestAccountDeletion(
  deps: RequestAccountDeletionDeps,
  args: {
    confirmationText: string;
    tokenIdentifier: string;
    clerkUserId: string;
  },
): Promise<string> {
  if (!isValidAccountDeletionConfirmation(args.confirmationText)) {
    throw new ConvexError("確認文言が一致しません");
  }
  const user = await deps.users.findByUserId(args.tokenIdentifier);
  if (!user) throw new ConvexError("User not found");
  await assertAccountDeletionNotInProgress(deps, args.tokenIdentifier);
  if (await isBlockedByActiveSystemAdmin(deps, user.docId)) {
    throw new ConvexError({ code: "ACCOUNT_DELETION_BLOCKED_SYSTEM_ADMIN" });
  }
  const { classification, orphanMemberships } = await loadClassificationOrThrow(
    deps,
    args.tokenIdentifier,
  );
  if (classification.blockingGroups.length)
    throw new ConvexError({
      code: "ACCOUNT_DELETION_BLOCKED",
      blockingGroups: classification.blockingGroups,
    });
  const now = Date.now();
  const requestId = await deps.requests.insert(
    buildAccountDeletionRequestInsert(args, user, classification, now),
  );
  await deleteOrphanedGroupMemberships(deps, orphanMemberships);
  await deps.users.setActiveGroup(user.docId, undefined, now);
  await deps.scheduler.schedulePrepareBatch(requestId);
  return requestId;
}
