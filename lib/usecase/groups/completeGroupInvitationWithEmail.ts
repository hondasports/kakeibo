/**
 * グループ招待確定ユースケース（internalMutation）。
 * groupInvitations への clerkInvitationId 追記と送信ジョブ作成を同じ mutation に閉じ込め、
 * どちらかが失敗したときは Convex transaction で両方を残さない。
 */
import { ConvexError } from "convex/values";
import { invitationEmailJobKey } from "../../domain/email/invitationJobs";
import { CLERK_INVITATION_EXPIRES_IN_DAYS } from "../../domain/groups/clerkInvitations";
import type { EnqueueJobDeps } from "../email/enqueueJob";
import { enqueueTransactionalEmailJob } from "../email/enqueueJob";
import type { GroupMutationDeps } from "./deps";
import { createGroupInvitationRecord } from "./createGroupInvitationRecord";
import { normalizeEmailOrThrow } from "./validation";

type CompleteGroupInvitationWithEmailDeps = Pick<
  GroupMutationDeps,
  "groups" | "invitations" | "memberships" | "users" | "invitationCleanup"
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
  const invitationId = await createGroupInvitationRecord(deps, args);
  const recipientEmail = normalizeEmailOrThrow(args.email);
  const [group, inviter] = await Promise.all([
    deps.groups.get(args.groupId),
    deps.users.findByUserId(args.invitedByUserId),
  ]);
  if (!group) {
    throw new ConvexError("招待を作成する権限がありません");
  }
  const inviterName = inviter?.displayName?.trim() || inviter?.email?.trim();
  if (!inviterName) {
    throw new ConvexError("招待者情報を取得できません");
  }

  await enqueueTransactionalEmailJob(deps.email, {
    templateType: "group_invitation",
    recipientEmail,
    businessDedupeKey: invitationEmailJobKey(args.clerkInvitationId, "initial", "group_invitation"),
    payloadJson: JSON.stringify({
      invitationUrl: args.invitationUrl,
      groupName: group.name,
      inviterName,
      expiresInDays: CLERK_INVITATION_EXPIRES_IN_DAYS,
    }),
  });

  return invitationId;
}
