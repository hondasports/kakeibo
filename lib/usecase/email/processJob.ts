import type { EmailJobActionRunner, EmailSender } from "../../domain/email/runner";
import type { EmailProviderError } from "../../email/model";
import { isInvitationEmailType } from "../../domain/email/model";
import type { TransactionalEmailJobRecord } from "../../domain/email/records";
import {
  buildInvitationRedactionFields,
  isEmailJobRetryDue,
  isTerminalEmailJobStatus,
  planSendFailure,
} from "../../domain/email/rules";
import type { EmailJobScheduler } from "../../domain/email/store";
import { buildTransactionalEmail } from "../../email/templateFactory";

export type ProcessEmailJobDeps = {
  runner: EmailJobActionRunner;
  sender: EmailSender;
  scheduler: EmailJobScheduler;
  now?: () => number;
};

type EmailJob = TransactionalEmailJobRecord;

/** 抑制対象のジョブを終了状態へ記録する。 */
async function markJobSuppressed(
  deps: ProcessEmailJobDeps,
  args: { job: EmailJob; jobId: string; updatedAt: number; reason?: string },
) {
  await deps.runner.markJobTerminal({
    jobId: args.jobId,
    status: "suppressed",
    ...buildInvitationRedactionFields(args.job),
    ...(args.reason === undefined
      ? {}
      : { errorMessage: args.reason, errorCode: "notification_disabled" }),
    updatedAt: args.updatedAt,
  });
}

/** 通知可否判定の失敗を終了または再試行へ記録する。 */
async function handleDeliveryDecisionFailure({
  deps,
  failedAt,
  job,
  jobId,
}: {
  deps: ProcessEmailJobDeps;
  failedAt: number;
  job: EmailJob;
  jobId: string;
}) {
  const plan = planSendFailure(
    {
      retryable: true,
      message: "Notification delivery decision unavailable",
      code: "unknown",
    },
    job.attemptCount + 1,
    failedAt,
  );
  if (plan.kind === "failed") {
    await deps.runner.markJobTerminal({
      jobId,
      status: "failed",
      ...buildInvitationRedactionFields(job),
      errorMessage: "Notification delivery decision unavailable",
      errorCode: "notification_decision_unavailable",
      updatedAt: failedAt,
    });
    return;
  }
  await deps.runner.markJobRetrying({
    jobId,
    status: "retrying",
    attemptCount: job.attemptCount + 1,
    nextRetryAt: plan.nextRetryAt,
    errorMessage: "Notification delivery decision unavailable",
    errorCode: "notification_decision_unavailable",
    updatedAt: failedAt,
  });
  await deps.scheduler.scheduleProcessJob(plan.delayMs, jobId);
}

/** 通知可否を取得し、取得失敗時の状態遷移まで行う。 */
async function resolveNotificationDeliveryDecision({
  deps,
  job,
  jobId,
  now,
}: {
  deps: ProcessEmailJobDeps;
  job: EmailJob;
  jobId: string;
  now: () => number;
}) {
  try {
    return await deps.runner.getNotificationDeliveryDecision({
      type: job.templateType,
      channel: "email",
      ...(job.recipientUserId === undefined ? {} : { userId: job.recipientUserId }),
    });
  } catch {
    await handleDeliveryDecisionFailure({ deps, failedAt: now(), job, jobId });
    return null;
  }
}

/** ジョブpayloadを解析し、不正JSONを失敗として記録する。 */
async function parseJobPayload({
  deps,
  job,
  jobId,
  now,
}: {
  deps: ProcessEmailJobDeps;
  job: EmailJob;
  jobId: string;
  now: () => number;
}): Promise<{ ok: true; payload: unknown } | { ok: false }> {
  try {
    return { ok: true, payload: JSON.parse(job.payloadJson) };
  } catch {
    await deps.runner.markJobTerminal({
      jobId,
      status: "failed",
      ...buildInvitationRedactionFields(job),
      errorMessage: "Invalid payload JSON",
      errorCode: "invalid_request",
      updatedAt: now(),
    });
    return { ok: false };
  }
}

const SEND_CLAIM_LEASE_MS = 2 * 60 * 1000;

/** テンプレートを組み立て、送信権を取ってからメール送信を実行する。 */
async function sendTransactionalEmail({
  deps,
  job,
  jobId,
  payload,
  claimedAt,
}: {
  deps: ProcessEmailJobDeps;
  job: EmailJob;
  jobId: string;
  payload: unknown;
  claimedAt: number;
}) {
  const built = await buildTransactionalEmail(job.templateType, payload as never);
  // 送信権の取得と取り消しをConvexのmutationで調停する。取り消しが先ならここで null、
  // ここで processing を取れた時点を送信開始済みとみなす。
  const claimed = await deps.runner.claimJobForSend({
    jobId,
    updatedAt: claimedAt,
    staleBefore: claimedAt - SEND_CLAIM_LEASE_MS,
  });
  if (!claimed) return null;
  // actionが落ちたときは、古いprocessingを後続が回収できるように監視を1本足す。
  await deps.scheduler.scheduleProcessJob(SEND_CLAIM_LEASE_MS, jobId);
  const result = await deps.sender.send({
    to: job.recipientEmail,
    subject: built.subject,
    html: built.html,
    text: built.text,
    idempotencyKey: jobId,
  });
  return { built, result };
}

/** 送信成功をジョブへ記録する。 */
async function markSuccessfulSend({
  built,
  deps,
  job,
  jobId,
  providerMessageId,
  sentAt,
}: {
  built: { html: string; text: string };
  deps: ProcessEmailJobDeps;
  job: EmailJob;
  jobId: string;
  providerMessageId: string;
  sentAt: number;
}) {
  // 招待メールは本文に招待URLを含むため、送信後は本文を保存せずpayloadJsonからもURLを消す。
  const isInvitation = isInvitationEmailType(job.templateType);
  await deps.runner.markJobSent({
    jobId,
    providerMessageId,
    status: "sent",
    ...(isInvitation ? {} : { html: built.html, text: built.text }),
    ...buildInvitationRedactionFields(job),
    updatedAt: sentAt,
  });
}

/** 送信失敗を終了または再試行として記録する。 */
async function recordSendFailure({
  deps,
  error,
  job,
  jobId,
  sentAt,
}: {
  deps: ProcessEmailJobDeps;
  error: EmailProviderError;
  job: EmailJob;
  jobId: string;
  sentAt: number;
}) {
  const nextAttempt = job.attemptCount + 1;
  const plan = planSendFailure(error, nextAttempt, sentAt);

  if (plan.kind === "failed") {
    await deps.runner.markJobTerminal({
      jobId,
      status: "failed",
      ...buildInvitationRedactionFields(job),
      errorMessage: error.message,
      errorCode: error.code,
      updatedAt: sentAt,
    });
    return;
  }

  await deps.runner.markJobRetrying({
    jobId,
    status: "retrying",
    attemptCount: nextAttempt,
    nextRetryAt: plan.nextRetryAt,
    errorMessage: error.message,
    errorCode: error.code,
    updatedAt: sentAt,
  });

  await deps.scheduler.scheduleProcessJob(plan.delayMs, jobId);
}

/** メールジョブを1回処理し、送信結果に応じて状態遷移する。 */
export async function processEmailJob(
  deps: ProcessEmailJobDeps,
  { jobId }: { jobId: string },
): Promise<void> {
  const now = deps.now ?? Date.now;
  const job = await deps.runner.getJob(jobId);
  if (!job || isTerminalEmailJobStatus(job.status)) return;

  // 別の処理が送信権を持っている最中は、通知判定や状態遷移で横取りしない。
  if (job.status === "processing" && job.updatedAt > now() - SEND_CLAIM_LEASE_MS) return;
  // 送信時に積んだ監視の起動が、再試行の予定時刻より先に来ても送らない（予定時刻の起動が送る）。
  if (!isEmailJobRetryDue(job, now())) return;

  if (job.cancelRequestedAt !== undefined) {
    await deps.runner.markJobTerminal({
      jobId,
      status: "suppressed",
      ...buildInvitationRedactionFields(job),
      errorMessage: "invitation revoked before delivery",
      errorCode: "invitation_revoked",
      updatedAt: now(),
    });
    return;
  }

  const suppression = await deps.runner.findSuppression(job.normalizedRecipientEmail);
  if (suppression) {
    await markJobSuppressed(deps, { job, jobId, updatedAt: now() });
    return;
  }

  const deliveryDecision = await resolveNotificationDeliveryDecision({ deps, job, jobId, now });
  if (!deliveryDecision) return;
  if (!deliveryDecision.enabled) {
    await markJobSuppressed(deps, {
      job,
      jobId,
      reason: deliveryDecision.reason ?? "notification_disabled",
      updatedAt: now(),
    });
    return;
  }

  const parsed = await parseJobPayload({ deps, job, jobId, now });
  if (!parsed.ok) return;

  const sent = await sendTransactionalEmail({
    deps,
    job,
    jobId,
    payload: parsed.payload,
    claimedAt: now(),
  });
  if (sent === null) return;
  const { built, result } = sent;
  const sentAt = now();
  if (result.ok) {
    await markSuccessfulSend({
      built,
      deps,
      job,
      jobId,
      providerMessageId: result.providerMessageId,
      sentAt,
    });
    return;
  }
  await recordSendFailure({ deps, error: result.error, job, jobId, sentAt });
}
