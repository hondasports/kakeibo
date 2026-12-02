import type { LineNotificationCompletion } from "../../domain/notifications/runner";
import {
  LINE_NOTIFICATION_LEASE_MS,
  LINE_RETRY_KEY_TTL_MS,
  isValidRetryKey,
  planLineNotificationRetry,
} from "../../domain/notifications/rules";
import type { ProcessLineNotificationJobDeps } from "./deps";

type Now = () => number;

/** LINE通知jobを終了状態へ記録する。 */
async function completeLineNotificationJob({
  args,
  attemptCount,
  completion,
  deps,
  now,
}: {
  args: { jobId: string };
  attemptCount: number;
  completion: LineNotificationCompletion;
  deps: ProcessLineNotificationJobDeps;
  now: Now;
}) {
  await deps.runner.completeJob({
    jobId: args.jobId,
    attemptCount,
    completion,
    now: now(),
  });
}

/** 処理権利を取得し、有効なretryKeyを持つjobだけを返す。 */
async function claimProcessableLineNotificationJob({
  args,
  deps,
  now,
}: {
  args: { jobId: string; retryKeyCandidate: string };
  deps: ProcessLineNotificationJobDeps;
  now: Now;
}) {
  const claim = await deps.runner.claimJob({
    jobId: args.jobId,
    retryKeyCandidate: args.retryKeyCandidate,
    leaseMs: LINE_NOTIFICATION_LEASE_MS,
    now: now(),
  });
  if (!claim.claimed) return null;

  const job = claim.job;
  const retryKey = job.retryKey;
  if (!retryKey || !isValidRetryKey(retryKey)) {
    await completeLineNotificationJob({
      args,
      attemptCount: job.attemptCount,
      completion: { outcome: "failed", errorCode: "invalid_retry_key" },
      deps,
      now,
    });
    return null;
  }
  return { job, retryKey };
}

/** 送信権利を確認し、leaseとretryKey期限が有効なjobだけを返す。 */
async function authorizeProcessableLineNotificationSend({
  args,
  deps,
  job,
  now,
  retryKey,
}: {
  args: { jobId: string };
  deps: ProcessLineNotificationJobDeps;
  job: { attemptCount: number };
  now: Now;
  retryKey: string;
}) {
  const sendAuthorization = await deps.runner.authorizeSend({
    jobId: args.jobId,
    attemptCount: job.attemptCount,
    retryKey,
    leaseMs: LINE_NOTIFICATION_LEASE_MS,
    now: now(),
  });
  if (!sendAuthorization.claimed) return null;

  const sendJob = sendAuthorization.job;
  if (sendJob.leaseUntil === undefined || now() >= sendJob.leaseUntil) {
    return null;
  }
  if (
    sendJob.firstAttemptAt !== undefined &&
    now() >= sendJob.firstAttemptAt + LINE_RETRY_KEY_TTL_MS
  ) {
    await completeLineNotificationJob({
      args,
      attemptCount: sendJob.attemptCount,
      completion: { outcome: "failed", errorCode: "retry_key_expired" },
      deps,
      now,
    });
    return null;
  }
  return sendJob;
}

/** LINE push送信結果をjobの終了・再試行状態へ変換する。 */
function resolveLineNotificationCompletion({
  now,
  result,
  sendJob,
}: {
  now: Now;
  result: Awaited<ReturnType<ProcessLineNotificationJobDeps["sender"]["send"]>>;
  sendJob: { attemptCount: number; firstAttemptAt?: number };
}): LineNotificationCompletion {
  if (result.kind === "sent") {
    return {
      outcome: "sent",
      ...(result.providerRequestId === undefined
        ? {}
        : { providerRequestId: result.providerRequestId }),
    };
  }
  if (result.kind === "permanent") {
    return { outcome: "failed", errorCode: result.errorCode };
  }

  const plan = planLineNotificationRetry({
    attemptCount: sendJob.attemptCount,
    firstAttemptAt: sendJob.firstAttemptAt ?? now(),
    now: now(),
  });
  return plan.kind === "retry"
    ? {
        outcome: "retrying",
        nextRetryAt: plan.nextRetryAt,
        errorCode: result.errorCode,
      }
    : { outcome: "failed", errorCode: plan.errorCode };
}

export async function processLineNotificationJob(
  deps: ProcessLineNotificationJobDeps,
  args: { jobId: string; retryKeyCandidate: string },
): Promise<void> {
  const now = deps.now ?? Date.now;
  const claimed = await claimProcessableLineNotificationJob({ args, deps, now });
  if (!claimed) return;

  const sendJob = await authorizeProcessableLineNotificationSend({
    args,
    deps,
    job: claimed.job,
    now,
    retryKey: claimed.retryKey,
  });
  if (!sendJob) return;

  const result = await deps.sender.send({
    to: sendJob.lineUserIdSnapshot,
    text: sendJob.text,
    retryKey: claimed.retryKey,
  });
  await completeLineNotificationJob({
    args,
    attemptCount: sendJob.attemptCount,
    completion: resolveLineNotificationCompletion({ now, result, sendJob }),
    deps,
    now,
  });
}
