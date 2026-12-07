import type { EmailProviderError } from "../../email/model";
import {
  DEFAULT_MAX_RETRY_ATTEMPTS,
  calculateRetryDelayMs,
  isMaxRetryAttemptsReached,
} from "../common/retry";
import { EMAIL_WEBHOOK_EVENT_TYPES, isInvitationEmailType } from "./model";
import type {
  EmailWebhookEventType,
  TransactionalEmailJobStatus,
  TransactionalEmailType,
} from "./model";
import type { TransactionalEmailJobRecord } from "./records";

const EMAIL_PROVIDER_NAME = "resend";

export const TERMINAL_EMAIL_JOB_STATUSES = [
  "sent",
  "delivered",
  "bounced",
  "complained",
  "suppressed",
  "failed",
] as const satisfies readonly TransactionalEmailJobStatus[];

export type TerminalEmailJobStatus = (typeof TERMINAL_EMAIL_JOB_STATUSES)[number];

export function isTerminalEmailJobStatus(
  status: TransactionalEmailJobStatus,
): status is TerminalEmailJobStatus {
  return (TERMINAL_EMAIL_JOB_STATUSES as readonly TransactionalEmailJobStatus[]).includes(status);
}

/** 送信権（processing）のリース。これより古い processing は、落ちたactionの残りとして後続が回収する。 */
export const EMAIL_SEND_CLAIM_LEASE_MS = 2 * 60 * 1000;

/**
 * 再試行待ち（retrying）のジョブは nextRetryAt に達するまで送らない。
 * 送信のたびに積む監視の起動が、バックオフの予定より先に再送するのを防ぐ。
 */
export function isEmailJobRetryDue(
  job: Pick<TransactionalEmailJobRecord, "status" | "nextRetryAt">,
  now: number,
): boolean {
  if (job.status !== "retrying") return true;
  return (job.nextRetryAt ?? 0) <= now;
}

/** 招待メールのpayloadJsonに入る、招待URLのキー。送信が終わったジョブから消す。 */
const INVITATION_URL_PAYLOAD_KEYS = ["invitationUrl"] as const;

/**
 * 招待URLを取り除いたpayloadJsonを返す。JSONとして読めないときは空objectにする（URLを残さない）。
 */
export function redactInvitationPayloadJson(payloadJson: string): string {
  let payload: unknown;
  try {
    payload = JSON.parse(payloadJson);
  } catch {
    return "{}";
  }
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return "{}";
  const rest: Record<string, unknown> = { ...payload };
  for (const key of INVITATION_URL_PAYLOAD_KEYS) delete rest[key];
  return JSON.stringify(rest);
}

/**
 * 送信が終わった（成功・終了失敗）ジョブへ書き込むときに、招待URLを消すための追加フィールド。
 * 招待メール以外は何も変えない。
 */
export function buildInvitationRedactionFields(
  job: Pick<TransactionalEmailJobRecord, "templateType" | "payloadJson">,
): { payloadJson?: string } {
  return isInvitationEmailType(job.templateType)
    ? { payloadJson: redactInvitationPayloadJson(job.payloadJson) }
    : {};
}

export const EMAIL_CLEANUP_BATCH_SIZE = 100;
const EMAIL_RETENTION_DAYS = 30;
const EMAIL_RETENTION_MS = EMAIL_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export function emailCleanupCutoff(now: number): number {
  return now - EMAIL_RETENTION_MS;
}

export function shouldContinueEmailCleanup(
  deletedJobCount: number,
  deletedEventCount: number,
): boolean {
  return (
    deletedJobCount >= EMAIL_CLEANUP_BATCH_SIZE || deletedEventCount >= EMAIL_CLEANUP_BATCH_SIZE
  );
}

export type NewTransactionalEmailJobFields = Omit<
  TransactionalEmailJobRecord,
  "id" | "creationTime"
>;

export function buildNewEmailJobFields(args: {
  templateType: TransactionalEmailType;
  payloadJson: string;
  recipientEmail: string;
  normalizedRecipientEmail: string;
  subject: string;
  businessDedupeKey?: string;
  invitationJobSequence?: number;
  recipientUserId?: string;
  now: number;
}): NewTransactionalEmailJobFields {
  return {
    templateType: args.templateType,
    payloadJson: args.payloadJson,
    recipientEmail: args.recipientEmail,
    normalizedRecipientEmail: args.normalizedRecipientEmail,
    subject: args.subject,
    ...(args.businessDedupeKey ? { businessDedupeKey: args.businessDedupeKey } : {}),
    ...(args.invitationJobSequence === undefined
      ? {}
      : { invitationJobSequence: args.invitationJobSequence }),
    ...(args.recipientUserId ? { recipientUserId: args.recipientUserId } : {}),
    provider: EMAIL_PROVIDER_NAME,
    status: "queued",
    attemptCount: 0,
    maxAttempts: DEFAULT_MAX_RETRY_ATTEMPTS,
    createdAt: args.now,
    updatedAt: args.now,
  };
}

type SendFailurePlan =
  | { kind: "failed" }
  | { kind: "retry"; nextAttempt: number; nextRetryAt: number; delayMs: number };

export function planSendFailure(
  error: Pick<EmailProviderError, "retryable" | "message" | "code">,
  nextAttempt: number,
  now: number,
): SendFailurePlan {
  if (!error.retryable || isMaxRetryAttemptsReached(nextAttempt)) {
    return { kind: "failed" };
  }
  const delay = calculateRetryDelayMs(nextAttempt);
  if (delay === null) {
    return { kind: "failed" };
  }
  return { kind: "retry", nextAttempt, nextRetryAt: now + delay, delayMs: delay };
}

type ResendWebhookPayloadFields = {
  providerMessageId?: string;
  recipientEmail?: string;
};

export type ResendWebhookPayloadData = {
  email_id?: string;
  created_at?: string;
  to?: string[];
  from?: string;
  subject?: string;
  bounce?: { type?: string };
  complaint?: { type?: string };
  suppressed?: { type?: string };
  failed?: { reason?: string };
};

export function extractResendEventFields(
  data: ResendWebhookPayloadData,
): ResendWebhookPayloadFields {
  return {
    providerMessageId: data.email_id,
    recipientEmail: data.to?.[0],
  };
}

export function isResendWebhookEventType(type: string): type is EmailWebhookEventType {
  return (EMAIL_WEBHOOK_EVENT_TYPES as readonly string[]).includes(type);
}
