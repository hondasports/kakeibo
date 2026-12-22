/**
 * AccountDeletionGuard の Convex 実装。
 * accountDeletion ドメインの既存ガードへ委譲する。
 */
import type { MutationCtx } from "../../../convex/_generated/server";
import type { AccountDeletionGuard } from "../../domain/groups/groupServices";
import { createAccountDeletionRequestReader } from "../accountDeletion/convexAccountDeletionRequestStore";
import { assertAccountDeletionNotInProgress } from "../../usecase/accountDeletion/classification";

export function createAccountDeletionGuard(ctx: Pick<MutationCtx, "db">): AccountDeletionGuard {
  return {
    async assertNotInProgress(userId) {
      await assertAccountDeletionNotInProgress(
        { requests: createAccountDeletionRequestReader(ctx) },
        userId,
      );
    },
  };
}
