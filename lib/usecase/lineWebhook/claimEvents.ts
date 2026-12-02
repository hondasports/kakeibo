/**
 * webhook イベントの claim/dedupe/delivery 振り分けユースケース。
 * claim と案内・画像ジョブ予約を同一 mutation 内で行い、LINE再送時の取りこぼしを防ぐ。
 */
import { ConvexError } from "convex/values";
import { resolveLineEventCommandText } from "../../domain/lineSummary/commands";
import {
  buildLinkedWebhookEventFields,
  buildPendingImageJobFields,
  buildUnlinkedWebhookEventFields,
  resolveUniqueActiveUserId,
} from "../../domain/lineWebhook/claimPlanning";
import { MAX_EVENTS_PER_REQUEST } from "../../domain/lineWebhook/payload";
import type { LineWebhookEventInput } from "../../domain/lineWebhook/payload";
import type { LineAccountLinkReader } from "../../domain/lineLink/accountLinkStore";
import type { LineWebhookScheduler } from "../../domain/lineWebhook/scheduler";
import type { LineImageJobStore } from "../../domain/lineWebhook/imageJobStore";
import type { LineWebhookEventStore } from "../../domain/lineWebhook/webhookEventStore";

export type ClaimEventsDeps = {
  webhookEvents: LineWebhookEventStore;
  imageJobs: LineImageJobStore;
  accountLinks: LineAccountLinkReader;
  scheduler: LineWebhookScheduler;
};

export type ClaimEventsResult = {
  claimedCount: number;
  duplicateCount: number;
  scheduledGuideCount: number;
  scheduledSummaryCount: number;
  scheduledImageCount: number;
};

type ClaimEventCounts = {
  claimedCount: number;
  duplicateCount: number;
  scheduledGuideCount: number;
  scheduledImageCount: number;
  scheduledSummaryCount: number;
};

type ActiveAccountLink = Awaited<
  ReturnType<LineAccountLinkReader["listActiveByLineUserId"]>
>[number];

/** 同一batch内・永続化済みの重複eventを除き、未処理eventだけを返す。 */
async function findUnprocessedLineEvent({
  deps,
  event,
  seenEventIds,
}: {
  deps: ClaimEventsDeps;
  event: LineWebhookEventInput;
  seenEventIds: Set<string>;
}) {
  if (seenEventIds.has(event.webhookEventId)) return false;
  seenEventIds.add(event.webhookEventId);

  // 既存データに重複があってもWebhook再送処理自体は継続できるようfirstを使う。
  const duplicate = await deps.webhookEvents.findByWebhookEventId(event.webhookEventId);
  return !duplicate;
}

/** 連携済みeventのサマリ返信を予約する。 */
async function scheduleLinkedSummaryReplyIfNeeded({
  activeLink,
  activeUserId,
  counts,
  deps,
  event,
  now,
}: {
  activeLink: ActiveAccountLink;
  activeUserId: string;
  counts: ClaimEventCounts;
  deps: ClaimEventsDeps;
  event: LineWebhookEventInput;
  now: number;
}) {
  const commandText = resolveLineEventCommandText(event);
  if (commandText === undefined || !event.replyToken) return;
  await deps.scheduler.scheduleSummaryReply({
    replyToken: event.replyToken,
    userId: activeUserId,
    linkId: activeLink.id,
    lineUserId: event.lineUserId,
    messageText: commandText,
    nowMs: event.eventTimestamp ?? now,
  });
  counts.scheduledSummaryCount += 1;
}

/** 連携済み画像eventの解析job登録と処理予約を行う。 */
async function scheduleLinkedImageProcessingIfNeeded({
  activeUserId,
  counts,
  deps,
  event,
  now,
}: {
  activeUserId: string;
  counts: ClaimEventCounts;
  deps: ClaimEventsDeps;
  event: LineWebhookEventInput;
  now: number;
}) {
  if (event.eventType !== "image" || !event.messageId) return;
  await deps.imageJobs.insert(
    buildPendingImageJobFields(event.webhookEventId, activeUserId, event.messageId, now),
  );
  await deps.scheduler.scheduleProcessLinkedImage({
    replyToken: event.replyToken ?? "",
    userId: activeUserId,
    webhookEventId: event.webhookEventId,
    messageId: event.messageId,
  });
  counts.scheduledImageCount += 1;
}

/** 連携済みLINE eventを記録し、必要な返信・画像処理を予約する。 */
async function claimLinkedLineEvent({
  activeLink,
  activeUserId,
  counts,
  deps,
  event,
  now,
}: {
  activeLink: ActiveAccountLink;
  activeUserId: string;
  counts: ClaimEventCounts;
  deps: ClaimEventsDeps;
  event: LineWebhookEventInput;
  now: number;
}) {
  await deps.webhookEvents.insert(buildLinkedWebhookEventFields(event, activeUserId, now));
  await scheduleLinkedSummaryReplyIfNeeded({
    activeLink,
    activeUserId,
    counts,
    deps,
    event,
    now,
  });
  await scheduleLinkedImageProcessingIfNeeded({ activeUserId, counts, deps, event, now });
}

/** 未連携LINE eventを記録し、必要なら連携案内を予約する。 */
async function claimUnlinkedLineEvent({
  counts,
  deps,
  event,
  now,
}: {
  counts: ClaimEventCounts;
  deps: ClaimEventsDeps;
  event: LineWebhookEventInput;
  now: number;
}) {
  await deps.webhookEvents.insert(buildUnlinkedWebhookEventFields(event, now));
  if (!event.replyToken) return;
  // claimと予約を同じmutationで行う。予約に失敗した場合はinsertも
  // ロールバックされ、LINE再送時に案内を取りこぼさない。
  await deps.scheduler.scheduleUnlinkedGuide({ replyToken: event.replyToken });
  counts.scheduledGuideCount += 1;
}

/** 連携状態に応じて1件のLINE eventをclaimする。 */
async function claimNewLineEvent({
  counts,
  deps,
  event,
}: {
  counts: ClaimEventCounts;
  deps: ClaimEventsDeps;
  event: LineWebhookEventInput;
}) {
  const activeLinks = await deps.accountLinks.listActiveByLineUserId(event.lineUserId, 2);
  const activeUserId = resolveUniqueActiveUserId(activeLinks);
  const activeLink = activeLinks[0];
  const now = Date.now();

  if (activeUserId && activeLink) {
    await claimLinkedLineEvent({ activeLink, activeUserId, counts, deps, event, now });
  } else {
    await claimUnlinkedLineEvent({ counts, deps, event, now });
  }
  counts.claimedCount += 1;
}

export async function claimEvents(
  deps: ClaimEventsDeps,
  events: LineWebhookEventInput[],
): Promise<ClaimEventsResult> {
  if (events.length > MAX_EVENTS_PER_REQUEST) {
    throw new ConvexError("Too many LINE webhook events");
  }

  const counts: ClaimEventCounts = {
    claimedCount: 0,
    duplicateCount: 0,
    scheduledGuideCount: 0,
    scheduledImageCount: 0,
    scheduledSummaryCount: 0,
  };
  const seenEventIds = new Set<string>();

  for (const event of events) {
    if (!(await findUnprocessedLineEvent({ deps, event, seenEventIds }))) {
      counts.duplicateCount += 1;
      continue;
    }
    await claimNewLineEvent({ counts, deps, event });
  }

  return counts;
}
