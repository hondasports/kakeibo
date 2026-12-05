import type { LineAccountLinkStore } from "../../domain/lineLink/accountLinkStore";
import type { LineLinkAuditLogStore } from "../../domain/lineLink/auditLogStore";
import type { FinalizeLineLinkResult } from "../../domain/lineLink/actionRunner";
import type { LineLinkRequestStore } from "../../domain/lineLink/requestStore";
import { canFinalizeRequest, hasLineLinkConflict } from "../../domain/lineLink/rules";

export async function finalizeLineLinkRequest(
  deps: {
    requests: LineLinkRequestStore;
    accountLinks: LineAccountLinkStore;
    audits: LineLinkAuditLogStore;
  },
  args: { requestId: string; userId: string; lineUserId: string; nonceHash: string },
  now = Date.now(),
): Promise<FinalizeLineLinkResult> {
  const request = await deps.requests.getById(args.requestId);
  if (!canFinalizeRequest(request, args.userId, args.nonceHash, now)) {
    if (request?.userId === args.userId && request.status === "claimed") {
      await deps.requests.patch(request.id, { status: "failed", codeVerifier: "", updatedAt: now });
    }
    return { ok: false, reason: "INVALID_CALLBACK" };
  }

  const existingLineLinks = await deps.accountLinks.listActiveByLineUserId(args.lineUserId);
  if (hasLineLinkConflict(existingLineLinks, args.userId)) {
    await recordLineLinkConflictFailure(deps, args, now);
    return { ok: false, reason: "LINE_LINK_CONFLICT" };
  }

  const existingUserLinks = await deps.accountLinks.listActiveByUserId(args.userId);
  await revokeActiveLinks(deps.accountLinks, [...existingUserLinks, ...existingLineLinks], now);
  await completeLinkRequest(deps, args, now);
  return { ok: true };
}

type FinalizeDeps = {
  requests: LineLinkRequestStore;
  accountLinks: LineAccountLinkStore;
  audits: LineLinkAuditLogStore;
};
type FinalizeArgs = { requestId: string; userId: string; lineUserId: string; nonceHash: string };

/** 競合時にrequestをfailedへ終端化し、監査ログへ理由つきで記録する。 */
async function recordLineLinkConflictFailure(
  deps: FinalizeDeps,
  args: FinalizeArgs,
  now: number,
): Promise<void> {
  await deps.requests.patch(args.requestId, {
    status: "failed",
    codeVerifier: "",
    updatedAt: now,
  });
  await deps.audits.insert({
    userId: args.userId,
    action: "failed",
    result: "failure",
    reasonCode: "LINE_LINK_CONFLICT",
    createdAt: now,
  });
}

/** 既存のactive連携をすべてrevokedへ遷移させる。 */
async function revokeActiveLinks(
  accountLinks: LineAccountLinkStore,
  links: Array<{ id: string }>,
  now: number,
): Promise<void> {
  const revokeTargetIds = new Set(links.map((link) => link.id));
  for (const linkId of revokeTargetIds) {
    await accountLinks.patch(linkId, {
      status: "revoked",
      revokedAt: now,
      updatedAt: now,
    });
  }
}

/** 新しいactive連携を挿入し、requestをcompletedへ終端化して監査ログへ成功を記録する。 */
async function completeLinkRequest(
  deps: FinalizeDeps,
  args: FinalizeArgs,
  now: number,
): Promise<void> {
  await deps.accountLinks.insert({
    userId: args.userId,
    lineUserId: args.lineUserId,
    status: "active",
    linkedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  await deps.requests.patch(args.requestId, {
    status: "completed",
    codeVerifier: "",
    completedAt: now,
    updatedAt: now,
  });
  await deps.audits.insert({
    userId: args.userId,
    action: "linked",
    result: "success",
    createdAt: now,
  });
}
