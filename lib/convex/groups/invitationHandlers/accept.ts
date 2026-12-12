import type {
  InvitationAcceptanceConsent,
  InvitationRecipient,
} from "../../../domain/groups/groupInvitation";
import type { MutationCtx } from "../../../../convex/_generated/server";
import type { Id } from "../../../../convex/_generated/dataModel";
import { acceptGroupInvitationForVerifiedEmails } from "../../../usecase/groups/acceptGroupInvitationForVerifiedEmails";
import { previewGroupInvitationForVerifiedEmails } from "../../../usecase/groups/previewGroupInvitationForVerifiedEmails";
import { createGroupMutationDeps } from "../groupUsecaseDeps";

export async function acceptGroupInvitationForVerifiedEmailsHandler(
  ctx: MutationCtx,
  args: InvitationRecipient & InvitationAcceptanceConsent,
) {
  const groupId = await acceptGroupInvitationForVerifiedEmails(createGroupMutationDeps(ctx), args);
  return groupId as Id<"groups">;
}

export async function previewGroupInvitationForVerifiedEmailsHandler(
  ctx: MutationCtx,
  args: InvitationRecipient,
) {
  const deps = createGroupMutationDeps(ctx);
  return await previewGroupInvitationForVerifiedEmails(
    { ...deps, invitationEligibility: deps.invitationCleanup },
    args,
  );
}
