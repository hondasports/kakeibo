import { resolveActiveLink } from "../../domain/lineLink/activeLink";
import { isActiveAccountDeletionStatus } from "../../domain/accountDeletion/status";
import { isGroupDeleted } from "../../domain/groups/lifecycle";
import {
  AI_REVIEW_REQUIRED_NOTIFICATION_TYPE,
  defaultNotificationEnabled,
  resolveNotificationDelivery,
} from "../../domain/notifications/model";
import type { LineNotificationEventOutcome } from "../../domain/notifications/records";
import {
  buildAiReviewEmailDedupeKey,
  buildAiReviewLineDedupeKey,
  buildAiReviewLineText,
} from "../../domain/notifications/rules";
import { MAX_RECEIPT_ANALYSIS_BATCH_FILES } from "../../domain/receiptAnalysisJobs/rules";
import { enqueueTransactionalEmailJob } from "../email/enqueueJob";
import type { AiReviewNotificationEnqueueDeps } from "./deps";

type EnqueueAiReviewNotificationsArgs = {
  batchId: string;
  userId: string;
};

type BatchRecord = NonNullable<
  Awaited<ReturnType<AiReviewNotificationEnqueueDeps["batches"]["getBatch"]>>
>;
type OwnedBatchRecord = BatchRecord & { createdByUserId: string };
type ActiveLinks = Awaited<
  ReturnType<AiReviewNotificationEnqueueDeps["links"]["listActiveByUserId"]>
>;
type ExistingLineJob = Awaited<
  ReturnType<AiReviewNotificationEnqueueDeps["lineJobs"]["findByBatchId"]>
>;

/** 通知対象の batch と確認待ち件数を読み込む。 */
async function loadOwnedPendingBatch(
  deps: AiReviewNotificationEnqueueDeps,
  args: EnqueueAiReviewNotificationsArgs,
) {
  const batch = await deps.batches.getBatch(args.batchId);
  if (!batch?.createdByUserId || batch.createdByUserId !== args.userId) return null;

  // 件数は通知を積むのと同じ transaction の中で、下書きの今の状態から数える。
  // 0件ならメールも LINE も積まず、LINE の重複防止（aiReviewLineNotificationConsumedAt）も立てない。
  const pendingCount = await deps.batches.countNeedsReviewDraftsByBatch(
    args.batchId,
    MAX_RECEIPT_ANALYSIS_BATCH_FILES,
  );
  if (pendingCount < 1) return null;
  return { batch: { ...batch, createdByUserId: batch.createdByUserId }, pendingCount };
}

/** 通知受信者のgroup・membership・userを読み込む。 */
async function loadRecipientContext(
  deps: AiReviewNotificationEnqueueDeps,
  batch: OwnedBatchRecord,
) {
  const [group, membership, user] = await Promise.all([
    deps.groups.get(batch.groupId),
    deps.memberships.findByGroupAndUser(batch.groupId, batch.createdByUserId),
    deps.users.findByUserId(batch.createdByUserId),
  ]);
  return { group, membership, user };
}

/** 通知を受けられる受信者情報だけを読み込む。 */
async function loadAvailableRecipient(
  deps: AiReviewNotificationEnqueueDeps,
  batch: OwnedBatchRecord,
) {
  const recipient = await loadRecipientContext(deps, batch);
  if (!recipient.group || isGroupDeleted(recipient.group)) return null;
  if (!recipient.membership || !recipient.user) return null;

  const deletionRequests = await deps.accountDeletionRequests.listByUser(batch.createdByUserId, 25);
  if (deletionRequests.some((request) => isActiveAccountDeletionStatus(request.status))) {
    return null;
  }
  return { ...recipient, membership: recipient.membership, user: recipient.user };
}

/** メールアドレスがある受信者へ確認依頼メールを積む。 */
async function enqueueAiReviewEmailIfNeeded({
  batchId,
  deps,
  now,
  pendingCount,
  user,
}: {
  batchId: string;
  deps: AiReviewNotificationEnqueueDeps;
  now: number;
  pendingCount: number;
  user: Awaited<ReturnType<AiReviewNotificationEnqueueDeps["users"]["findByUserId"]>>;
}) {
  if (user?.email) {
    await enqueueTransactionalEmailJob(
      { jobs: deps.emailJobs, scheduler: deps.emailScheduler, now: () => now },
      {
        templateType: AI_REVIEW_REQUIRED_NOTIFICATION_TYPE,
        payloadJson: JSON.stringify({ pendingCount: pendingCount }),
        recipientEmail: user.email,
        recipientUserId: user.userId,
        businessDedupeKey: buildAiReviewEmailDedupeKey(batchId),
      },
    );
  }
}

/** LINE通知の設定・連携・既存記録を読み込む。 */
async function loadLineNotificationState(
  deps: AiReviewNotificationEnqueueDeps,
  batch: OwnedBatchRecord,
  batchId: string,
  lineDedupeKey: string,
) {
  const [lineSetting, activeLinks, existingLineJob, existingLineEvent] = await Promise.all([
    deps.settings.findByTypeAndChannel(AI_REVIEW_REQUIRED_NOTIFICATION_TYPE, "line"),
    deps.links.listActiveByUserId(batch.createdByUserId),
    deps.lineJobs.findByBatchId(batchId),
    deps.lineEvents.findByDedupeKey(lineDedupeKey),
  ]);
  return { activeLinks, existingLineEvent, existingLineJob, lineSetting };
}

/** LINE通知を送るか止めるかを判定する。 */
function resolveLineNotificationOutcome({
  activeLinks,
  existingLineJob,
  lineSetting,
  user,
}: {
  activeLinks: ActiveLinks;
  existingLineJob: ExistingLineJob;
  lineSetting: Awaited<
    ReturnType<AiReviewNotificationEnqueueDeps["settings"]["findByTypeAndChannel"]>
  >;
  user: NonNullable<Awaited<ReturnType<AiReviewNotificationEnqueueDeps["users"]["findByUserId"]>>>;
}) {
  const lineDecision = resolveNotificationDelivery({
    type: AI_REVIEW_REQUIRED_NOTIFICATION_TYPE,
    channel: "line",
    globalEnabled:
      lineSetting?.enabled ??
      defaultNotificationEnabled(AI_REVIEW_REQUIRED_NOTIFICATION_TYPE, "line"),
    personalEnabled: user.notificationPreferences?.aiReviewRequiredLineEnabled,
  });

  const activeLink = resolveActiveLink(activeLinks);
  let outcome: LineNotificationEventOutcome = "queued";
  let skipReason: string | undefined;
  if (existingLineJob) outcome = "queued";
  else if (!lineDecision.enabled) {
    outcome = "skipped";
    skipReason = "notification_disabled";
  } else if (activeLink.kind === "none") {
    outcome = "skipped";
    skipReason = "user_unlinked";
  } else if (activeLink.kind === "multiple") {
    outcome = "skipped";
    skipReason = "link_ambiguous";
  }
  return { activeLink, outcome, skipReason };
}

/** LINE通知の判定結果とbatch消費時刻を記録する。 */
async function recordLineNotificationConsumption({
  batch,
  batchId,
  deps,
  existingLineEvent,
  lineDedupeKey,
  now,
  outcome,
  skipReason,
}: {
  batch: OwnedBatchRecord;
  batchId: string;
  deps: AiReviewNotificationEnqueueDeps;
  existingLineEvent: Awaited<
    ReturnType<AiReviewNotificationEnqueueDeps["lineEvents"]["findByDedupeKey"]>
  >;
  lineDedupeKey: string;
  now: number;
  outcome: LineNotificationEventOutcome;
  skipReason: string | undefined;
}) {
  if (!existingLineEvent) {
    await deps.lineEvents.insert({
      userId: batch.createdByUserId,
      batchId,
      type: AI_REVIEW_REQUIRED_NOTIFICATION_TYPE,
      dedupeKey: lineDedupeKey,
      outcome,
      reason: skipReason,
      createdAt: now,
      updatedAt: now,
    });
  }
  await deps.batches.patchBatch(batchId, {
    aiReviewLineNotificationConsumedAt: now,
  });
}

/** 送信可能なLINE通知jobを積んで処理を予約する。 */
async function enqueueAiReviewLineJob({
  batch,
  batchId,
  deps,
  link,
  now,
  pendingCount,
}: {
  batch: OwnedBatchRecord;
  batchId: string;
  deps: AiReviewNotificationEnqueueDeps;
  link: Extract<ReturnType<typeof resolveActiveLink>, { kind: "single" }>["link"];
  now: number;
  pendingCount: number;
}) {
  const lineJobId = await deps.lineJobs.insert({
    userId: batch.createdByUserId,
    batchId,
    type: AI_REVIEW_REQUIRED_NOTIFICATION_TYPE,
    pendingCount: pendingCount,
    linkId: link.id,
    linkedAtSnapshot: link.linkedAt,
    lineUserIdSnapshot: link.lineUserId,
    text: buildAiReviewLineText(pendingCount),
    status: "queued",
    attemptCount: 0,
    createdAt: now,
    updatedAt: now,
  });
  await deps.lineScheduler.scheduleProcessJob(0, lineJobId);
}

/** AIレビュー待ちのメール・LINE通知を冪等に積む。 */
export async function enqueueAiReviewNotifications(
  deps: AiReviewNotificationEnqueueDeps,
  args: EnqueueAiReviewNotificationsArgs,
): Promise<void> {
  const target = await loadOwnedPendingBatch(deps, args);
  if (!target) return;
  const { batch, pendingCount } = target;
  const now = (deps.now ?? Date.now)();

  const recipient = await loadAvailableRecipient(deps, batch);
  if (!recipient) return;

  await enqueueAiReviewEmailIfNeeded({
    batchId: args.batchId,
    deps,
    now,
    pendingCount,
    user: recipient.user,
  });
  if (batch.aiReviewLineNotificationConsumedAt !== undefined) return;

  const lineDedupeKey = buildAiReviewLineDedupeKey(args.batchId);
  const lineState = await loadLineNotificationState(deps, batch, args.batchId, lineDedupeKey);
  const lineOutcome = resolveLineNotificationOutcome({
    activeLinks: lineState.activeLinks,
    existingLineJob: lineState.existingLineJob,
    lineSetting: lineState.lineSetting,
    user: recipient.user,
  });
  await recordLineNotificationConsumption({
    batch,
    batchId: args.batchId,
    deps,
    existingLineEvent: lineState.existingLineEvent,
    lineDedupeKey,
    now,
    outcome: lineOutcome.outcome,
    skipReason: lineOutcome.skipReason,
  });
  if (
    lineState.existingLineEvent ||
    lineState.existingLineJob ||
    lineOutcome.outcome === "skipped" ||
    lineOutcome.activeLink.kind !== "single"
  ) {
    return;
  }

  await enqueueAiReviewLineJob({
    batch,
    batchId: args.batchId,
    deps,
    link: lineOutcome.activeLink.link,
    now,
    pendingCount,
  });
}
