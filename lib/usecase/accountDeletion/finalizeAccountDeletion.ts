/**
 * 退会完了処理（internalMutation）。
 * purge 関連→ユーザー紐付きデータ（ACCOUNT_DELETION_USER_PURGE_TABLES の順。LINE通知→LINE連携の順）→完了メール→
 * ユーザー削除→リクエスト completed 化の順で進め、残存があれば自身を再スケジュールする。
 */
import { ConvexError } from "convex/values";
import { isAccountDeletionFinalizableStatus } from "../../domain/accountDeletion/status";
import { ACCOUNT_DELETION_USER_PURGE_TABLES } from "../../domain/accountDeletion/userDataPurgeStore";
import { ACCOUNT_DELETION_WORKFLOW_BATCH_SIZE } from "./constants";
import type { AccountDeletionMutationDeps } from "./deps";

type FinalizeAccountDeletionDeps = Pick<
  AccountDeletionMutationDeps,
  "requests" | "purges" | "userData" | "users" | "emailQueue" | "scheduler"
>;

/** purge関連レコードを1批削除する。1批処理したらtrue。 */
async function purgeCompletedRelationsBatch(
  deps: Pick<FinalizeAccountDeletionDeps, "purges" | "scheduler">,
  requestId: string,
): Promise<boolean> {
  const purgeRelations = await deps.purges.takeByRequest(
    requestId,
    ACCOUNT_DELETION_WORKFLOW_BATCH_SIZE,
  );
  if (purgeRelations.length === 0) return false;
  // identity_deleted へ進んだ時点で全 purge は completed のはず。未完了が残るなら中途半端な削除を避ける。
  if (purgeRelations.some((relation) => relation.status !== "completed"))
    throw new ConvexError("Account deletion purge is not completed");
  for (const relation of purgeRelations) {
    await deps.purges.delete(relation.id);
  }
  await deps.scheduler.scheduleFinalize(requestId);
  return true;
}

/** ユーザー紐付きデータを1批削除する。1批処理したらtrue。 */
async function purgeUserScopedDataBatch(
  deps: Pick<FinalizeAccountDeletionDeps, "userData" | "scheduler">,
  requestId: string,
  userId: string,
): Promise<boolean> {
  for (const table of ACCOUNT_DELETION_USER_PURGE_TABLES) {
    const ids = await deps.userData.takeUserScopedIds(
      table,
      userId,
      ACCOUNT_DELETION_WORKFLOW_BATCH_SIZE,
    );
    if (ids.length > 0) {
      for (const id of ids) {
        await deps.userData.deleteDocument(id);
      }
      await deps.scheduler.scheduleFinalize(requestId);
      return true;
    }
  }
  return false;
}

/** 退会完了メールをenqueueする。 */
async function enqueueCompletionEmail(
  deps: Pick<FinalizeAccountDeletionDeps, "emailQueue">,
  request: {
    recipientEmailSnapshot: string;
    leftGroupCount: number;
    deletedGroupCount: number;
  },
  requestId: string,
) {
  await deps.emailQueue.enqueue({
    templateType: "account_deletion_completed",
    recipientEmail: request.recipientEmailSnapshot,
    payloadJson: JSON.stringify({
      leftGroupCount: request.leftGroupCount,
      deletedGroupCount: request.deletedGroupCount,
    }),
    businessDedupeKey: `account-deletion-completed/${requestId}`,
  });
}

export async function finalizeAccountDeletion(
  deps: FinalizeAccountDeletionDeps,
  args: { requestId: string },
): Promise<void> {
  const request = await deps.requests.get(args.requestId);
  if (!request || request.status === "completed") return;
  if (!isAccountDeletionFinalizableStatus(request.status))
    throw new ConvexError("Account deletion is not ready to finalize");

  if (await purgeCompletedRelationsBatch(deps, args.requestId)) return;
  if (await purgeUserScopedDataBatch(deps, args.requestId, request.userId)) return;

  if (request.recipientEmailSnapshot)
    await enqueueCompletionEmail(
      deps,
      {
        recipientEmailSnapshot: request.recipientEmailSnapshot,
        leftGroupCount: request.leftGroupCount,
        deletedGroupCount: request.deletedGroupCount,
      },
      args.requestId,
    );

  const user = await deps.users.findByUserId(request.userId);
  if (user) await deps.users.deleteById(user.docId);
  await deps.requests.patch(args.requestId, {
    status: "completed",
    completedAt: Date.now(),
    updatedAt: Date.now(),
    nextRetryAt: undefined,
    lastErrorCode: undefined,
    lastErrorMessage: undefined,
    recipientEmailSnapshot: undefined,
  });
}
