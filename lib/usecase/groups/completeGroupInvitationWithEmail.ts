/**
 * グループ招待確定ユースケース（internalMutation）。
 * groupInvitations への clerkInvitationId 追記と送信ジョブ作成を同じ mutation に閉じ込め、
 * どちらかが失敗したときは Convex transaction で両方を残さない。
 */
import { ConvexError } from "convex/values";
import { invitationEmailJobKey } from "../../domain/email/invitationJobs";
import { CLERK_INVITATION_EXPIRES_IN_DAYS } from "../../domain/groups/clerkInvitations";
import { resolveGroupInvitationInviterName } from "../../domain/groups/inviterDisplayName";
import type { EnqueueJobDeps } from "../email/enqueueJob";
import { enqueueTransactionalEmailJob } from "../email/enqueueJob";
import type { GroupMutationDeps } from "./deps";
import { createGroupInvitationRecord } from "./createGroupInvitationRecord";
import { normalizeEmailOrThrow } from "./validation";

type CompleteGroupInvitationWithEmailDeps = Pick<
  GroupMutationDeps,
  | "groups"
  | "invitations"
  | "memberships"
  | "users"
  | "invitationCleanup"
  | "suppressions"
  | "notificationSettings"
> & {
  email: EnqueueJobDeps;
};

type CompleteGroupInvitationWithEmailArgs = {
  groupId: string;
  email: string;
  token: string;
  invitedByUserId: string;
  clerkInvitationId: string;
  invitationUrl: string;
};

export async function completeGroupInvitationWithEmail(
  deps: CompleteGroupInvitationWithEmailDeps,
  args: CompleteGroupInvitationWithEmailArgs,
): Promise<string> {
  // 予約行が無ければ、招待した相手が Clerk の応答を待つ間に退会して削除されている。作り直さずに拒否する。
  if ((await deps.invitations.findByToken(args.token)) === null) {
    throw new ConvexError("この招待は無効になりました。もう一度お試しください");
  }
  const invitationId = await createGroupInvitationRecord(deps, args);
  const recipientEmail = normalizeEmailOrThrow(args.email);
  const [group, inviter] = await Promise.all([
    deps.groups.get(args.groupId),
    deps.users.findByUserId(args.invitedByUserId),
  ]);
  if (!group) {
    throw new ConvexError("招待を作成する権限がありません");
  }
  const inviterName = resolveGroupInvitationInviterName({
    displayName: inviter?.displayName,
    email: inviter?.email,
  });

  await enqueueTransactionalEmailJob(deps.email, {
    templateType: "group_invitation",
    recipientEmail,
    businessDedupeKey: invitationEmailJobKey(args.clerkInvitationId, "initial", "group_invitation"),
    payloadJson: JSON.stringify({
      invitationUrl: args.invitationUrl,
      groupName: group.name,
      ...(inviterName ? { inviterName } : {}),
      expiresInDays: CLERK_INVITATION_EXPIRES_IN_DAYS,
    }),
  });

  return invitationId;
}
