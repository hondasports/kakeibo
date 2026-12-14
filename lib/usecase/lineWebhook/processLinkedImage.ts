/**
 * 連携済み画像メッセージの処理ユースケース。
 * ジョブ確認→コンテキスト判定→コンテンツ取得→下書き生成→応答文返却の順序はベースと同一。
 * 失敗時は attempt<2 まで 1秒後にリトライし、上限超過時は failed へ遷移させる。
 */
import { LineImageContentTooLargeError, toImageDataUrl } from "../../domain/lineImage/content";
import {
  LINE_IMAGE_FETCH_FAILED_MESSAGE,
  buildLineImageReviewUrl,
  formatLineImageAnalysisFailedReply,
  formatLineImageDraftCreatedReply,
} from "../../domain/lineImage/reply";
import { replyForCompletedImageJob, replyForImageSkipReason } from "../../domain/lineWebhook/reply";
import type { LineImageSkipReason } from "../../domain/lineWebhook/records";
import type {
  LineActionScheduler,
  LineImageAnalysisQuotaRunner,
  LineImageContentReader,
  LineImageContextReader,
  LineImageDraftRunner,
  LineImageJobRunner,
  LineReplySender,
  ProcessLinkedImageRetryArgs,
} from "../../domain/lineWebhook/actionRunner";

const IMAGE_RETRY_DELAY_MS = 1_000;
const MAX_IMAGE_RETRIES = 2;

export type ProcessLinkedImageDeps = {
  imageJobs: LineImageJobRunner;
  imageContext: LineImageContextReader;
  drafts: LineImageDraftRunner;
  contentReader: LineImageContentReader;
  replySender: LineReplySender;
  actionScheduler: LineActionScheduler;
  analysisQuota: LineImageAnalysisQuotaRunner;
};

export type ProcessLinkedImageArgs = {
  replyToken: string;
  userId: string;
  webhookEventId: string;
  messageId: string;
  attempt?: number;
};

async function skipJob(
  deps: ProcessLinkedImageDeps,
  webhookEventId: string,
  skipReason: LineImageSkipReason,
): Promise<string> {
  await deps.imageJobs.markImageJobSkipped(webhookEventId, skipReason);
  return replyForImageSkipReason(skipReason);
}

type ImageProcessingContext = Awaited<
  ReturnType<LineImageContextReader["loadImageProcessingContext"]>
>;

/** 連携・同意・グループ状態を検証し、処理可能ならgroupIdを、不可ならskip理由を返す。 */
function resolveGroupContextOrSkip(
  context: ImageProcessingContext,
): { groupId: string } | { skipReason: LineImageSkipReason } {
  if (!context.hasUniqueActiveLink) {
    return { skipReason: "unlinked" };
  }
  if (!context.hasConsent) {
    return { skipReason: "no_consent" };
  }
  if (context.groupStatus === "no_group") {
    return { skipReason: "no_group" };
  }
  if (context.groupStatus !== "resolved" || context.groupId === undefined) {
    return { skipReason: "unresolved_group" };
  }
  return { groupId: context.groupId };
}

/** 画像コンテンツを取得してdataUrlへ変換する。失敗種別ごとにskip理由を返す。 */
async function loadImageDataUrlOrSkip(
  deps: ProcessLinkedImageDeps,
  messageId: string,
): Promise<{ dataUrl: string } | { skipReason: LineImageSkipReason }> {
  let content;
  try {
    content = await deps.contentReader.getMessageContent(messageId);
  } catch (error) {
    if (error instanceof LineImageContentTooLargeError) {
      return { skipReason: "too_large" };
    }
    return { skipReason: "fetch_failed" };
  }

  const dataUrl = toImageDataUrl(content);
  if (!dataUrl.ok) {
    return { skipReason: dataUrl.error === "too_large" ? "too_large" : "invalid_image" };
  }
  return { dataUrl: dataUrl.dataUrl };
}

export async function buildLinkedImageReply(
  deps: ProcessLinkedImageDeps,
  args: ProcessLinkedImageArgs,
): Promise<string> {
  const job = await deps.imageJobs.getImageJob(args.webhookEventId);
  if (job === null) {
    return LINE_IMAGE_FETCH_FAILED_MESSAGE;
  }
  if (job.status !== "pending") {
    return replyForCompletedImageJob(job);
  }

  const context = await deps.imageContext.loadImageProcessingContext(job.userId);
  const groupResolution = resolveGroupContextOrSkip(context);
  if ("skipReason" in groupResolution) {
    return await skipJob(deps, args.webhookEventId, groupResolution.skipReason);
  }

  const imageData = await loadImageDataUrlOrSkip(deps, job.messageId);
  if ("skipReason" in imageData) {
    return await skipJob(deps, args.webhookEventId, imageData.skipReason);
  }

  // 有料解析の開始前に、Webと共有の日次利用枠を消費する。
  // 消費はjobごとに高々1回で、消費時点の所属を atomic に再確認する。
  // 上限に達していれば有料解析（createDraftFromImage）は実行せず、上限の案内を返す。
  const consumption = await deps.analysisQuota.consumeAnalysisQuota({
    groupId: groupResolution.groupId,
    webhookEventId: args.webhookEventId,
  });
  if (consumption.outcome === "capped") {
    return await skipJob(deps, args.webhookEventId, "daily_limit");
  }
  if (consumption.outcome === "membership_lost") {
    return await skipJob(deps, args.webhookEventId, "no_group");
  }

  const draft = await deps.drafts.createDraftFromImage({
    userId: job.userId,
    groupId: groupResolution.groupId,
    imageDataUrl: imageData.dataUrl,
    categories: context.categories,
  });
  if (draft.status === "failed") {
    await deps.imageJobs.markImageJobFailed(args.webhookEventId, draft.draftId);
    return formatLineImageAnalysisFailedReply(buildLineImageReviewUrl());
  }

  const { autoRegistrationScheduled } = await deps.imageJobs.markImageJobDrafted(
    args.webhookEventId,
    draft.draftId,
  );
  const replyMode = autoRegistrationScheduled
    ? "auto_registration_scheduled"
    : draft.status === "needs_review"
      ? "not_ready"
      : undefined;
  return formatLineImageDraftCreatedReply(buildLineImageReviewUrl(), replyMode);
}

export async function processLinkedImage(
  deps: ProcessLinkedImageDeps,
  args: ProcessLinkedImageArgs,
): Promise<null> {
  const attempt = args.attempt ?? 0;
  try {
    const replyText = await buildLinkedImageReply(deps, args);
    if (args.replyToken) {
      await deps.replySender.sendTextReply(args.replyToken, replyText);
    }
  } catch {
    if (attempt < MAX_IMAGE_RETRIES) {
      const retryArgs: ProcessLinkedImageRetryArgs = {
        replyToken: args.replyToken,
        userId: args.userId,
        webhookEventId: args.webhookEventId,
        messageId: args.messageId,
        attempt: attempt + 1,
      };
      await deps.actionScheduler.scheduleProcessLinkedImageRetry(IMAGE_RETRY_DELAY_MS, retryArgs);
      return null;
    }
    console.error("LINE image processing failed", {
      webhookEventId: args.webhookEventId,
      attempt,
    });
    await deps.imageJobs.markImageJobFailed(args.webhookEventId);
  }
  return null;
}
