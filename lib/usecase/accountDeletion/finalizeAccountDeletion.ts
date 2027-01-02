/**
 * 退会完了処理（internalMutation）。
 * purge 関連→ユーザー紐付きデータ（ACCOUNT_DELETION_USER_PURGE_TABLES の順。LINE通知→LINE連携の順）→
 * 残るグループの識別子（作成者・招待）→完了メール→
 * ユーザー削除→リクエスト completed 化の順で進め、残存があれば続きを予約する。
 */
import { ConvexError } from "convex/values";
import { isAccountDeletionFinalizableStatus } from "../../domain/accountDeletion/status";
import { ACCOUNT_DELETION_CREATOR_TABLES } from "../../domain/accountDeletion/residualIdentifierStore";
import { ACCOUNT_DELETION_USER_PURGE_TABLES } from "../../domain/accountDeletion/userDataPurgeStore";
import { ACCOUNT_DELETION_WORKFLOW_BATCH_SIZE } from "./constants";
import type { AccountDeletionMutationDeps } from "./deps";

/**
 * 1批処理した後の続きを予約する。mutation を直接予約すると、続きの失敗を誰も捕まえず、本人がログインも
 * 再試行もできないまま止まる。失敗を再試行へ回す processAccountDeletion を通す。
 */
async function scheduleContinuation(
  deps: Pick<AccountDeletionMutationDeps, "requests" | "scheduler">,
  requestId: string,
) {
  // updatedAt は「最後に進んだ時刻」。止まった退会の復旧（recoverStrandedAccountDeletions）が使う。
  await deps.requests.patch(requestId, {
    status: "identity_deleted",
    nextRetryAt: undefined,
    updatedAt: Date.now(),
  });
  await deps.scheduler.scheduleProcess(requestId);
}

type FinalizeAccountDeletionDeps = Pick<
  AccountDeletionMutationDeps,
  "requests" | "purges" | "userData" | "residualIdentifiers" | "users" | "emailQueue" | "scheduler"
>;

/** purge関連レコードを1批削除する。1批処理したらtrue。 */
async function purgeCompletedRelationsBatch(
  deps: Pick<FinalizeAccountDeletionDeps, "requests" | "purges" | "scheduler">,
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
  await scheduleContinuation(deps, requestId);
  return true;
}

/** ユーザー紐付きデータを1批削除する。1批処理したらtrue。 */
async function purgeUserScopedDataBatch(
  deps: Pick<FinalizeAccountDeletionDeps, "requests" | "userData" | "scheduler">,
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
      await scheduleContinuation(deps, requestId);
      return true;
    }
  }
  return false;
}

/** 残るグループのデータから、本人の識別子を1批取り除く。1批処理したらtrue。 */
async function removeResidualIdentifiersBatch(
  deps: Pick<FinalizeAccountDeletionDeps, "requests" | "residualIdentifiers" | "scheduler">,
  args: { requestId: string; userId: string; email: string | undefined; identityDeletedAt: number },
): Promise<boolean> {
  const store = deps.residualIdentifiers;
  const limit = ACCOUNT_DELETION_WORKFLOW_BATCH_SIZE;
  const { email, userId } = args;
  const steps = [
    ...ACCOUNT_DELETION_CREATOR_TABLES.map(
      (table) => () => store.clearCreator(table, userId, limit),
    ),
    () => store.deleteAcceptedInvitations(userId, limit),
    () =>
      email
        ? store.deleteInvitationsForEmail(
            { email, userId, issuedAtOrBefore: args.identityDeletedAt },
            limit,
          )
        : Promise.resolve(0),
    () => store.anonymizeSentInvitations(userId, limit),
  ];
  for (const step of steps) {
    if ((await step()) > 0) {
      await scheduleContinuation(deps, args.requestId);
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

  const user = await deps.users.findByUserId(request.userId);
  const residualArgs = {
    requestId: args.requestId,
    userId: request.userId,
    email: user?.email ?? request.recipientEmailSnapshot,
    identityDeletedAt: request.identityDeletedAt ?? request.createdAt,
  };
  if (await removeResidualIdentifiersBatch(deps, residualArgs)) return;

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
