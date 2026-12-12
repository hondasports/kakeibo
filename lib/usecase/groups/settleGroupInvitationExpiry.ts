/**
 * 期限切れpending招待を expired へ確定するユースケース（internalMutation）。
 * 拒否を返す本体mutationとは分離する。拒否側で patch してから throw すると
 * mutation の rollback で確定が取り消され、招待が pending のまま残り続けるため。
 * action は本体の preview/accept を呼ぶ前にこれを呼び、状態を先に確定させる。
 */
import { isGroupInvitationExpired } from "../../domain/groups/groupInvitation";
import type { GroupInvitationRepository } from "../../domain/groups/groupInvitationRepository";

export async function settleGroupInvitationExpiry(
  deps: {
    invitations: Pick<GroupInvitationRepository, "findByToken" | "patch">;
  },
  args: { token: string },
): Promise<void> {
  const invite = await deps.invitations.findByToken(args.token);
  if (invite === null || invite.status !== "pending") {
    return;
  }
  const now = Date.now();
  if (isGroupInvitationExpired(invite, now)) {
    await deps.invitations.patch(invite.id, { status: "expired", updatedAt: now });
  }
}
