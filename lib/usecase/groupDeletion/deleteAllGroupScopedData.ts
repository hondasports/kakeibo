/**
 * E2E クリーンアップ用のグループ紐付きデータ全物理削除（内部ステップ）。
 * 既存 deleteGroupPhysically.deleteAllGroupScopedData の移植 —
 * `users` と Clerk アカウントは削除しない。通知受信者・削除ジョブ自体も対象外。
 * storage ファイルはメタデータ確認なしで削除を試みる（ベース挙動を維持）。
 */
import { GROUP_DELETION_PURGE_STAGES } from "../../domain/groupDeletion/stages";
import type { GroupDeletionMutationDeps } from "./deps";

export async function deleteAllGroupScopedData(
  deps: Pick<GroupDeletionMutationDeps, "purge" | "openEmailJobs">,
  groupId: string,
): Promise<void> {
  for (const stage of GROUP_DELETION_PURGE_STAGES) {
    const documents = await deps.purge.listAllStageDocuments(stage, groupId);
    for (const document of documents) {
      if (stage === "sourceDocuments" && document.imageStorageId !== undefined) {
        await deps.purge.deleteStorageFile(document.imageStorageId);
      }
      if (stage === "groupInvitations" && document.clerkInvitationId !== undefined) {
        await deps.openEmailJobs.cancelOpen(document.clerkInvitationId, Date.now());
      }
      await deps.purge.deleteDocument(document.id);
    }
  }
  await deps.purge.deleteGroup(groupId);
}
