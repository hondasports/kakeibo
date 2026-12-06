export const TRANSACTIONAL_EMAIL_TYPES = [
  "email_delivery_test",
  "group_membership_removed",
  "group_role_changed",
  "group_ownership_received",
  "group_ownership_transferred",
  "group_deletion_started",
  "group_deletion_failed",
  "group_deleted",
  "ai_review_required",
  "account_deletion_completed",
  "service_invitation",
  "group_invitation",
] as const;

export type TransactionalEmailType = (typeof TRANSACTIONAL_EMAIL_TYPES)[number];

/**
 * 招待URLを本文・payloadJsonに含むメールの種別。
 * 送信が終わったジョブからは本文とURLを消す（processJob）。グループ招待のメールを足すときもここへ加える。
 */
export const INVITATION_EMAIL_TYPES = [
  "service_invitation",
  "group_invitation",
] as const satisfies readonly TransactionalEmailType[];

export type InvitationEmailType = (typeof INVITATION_EMAIL_TYPES)[number];

export function isInvitationEmailType(type: TransactionalEmailType): boolean {
  return (INVITATION_EMAIL_TYPES as readonly TransactionalEmailType[]).includes(type);
}

export const TRANSACTIONAL_EMAIL_JOB_STATUSES = [
  "queued",
  "processing",
  "sent",
  "delivered",
  "bounced",
  "complained",
  "suppressed",
  "failed",
  "retrying",
] as const;

export type TransactionalEmailJobStatus = (typeof TRANSACTIONAL_EMAIL_JOB_STATUSES)[number];

/** webhook から報告されうる job status の部分集合。 */
export const EMAIL_WEBHOOK_REPORTED_STATUSES = [
  "sent",
  "delivered",
  "bounced",
  "complained",
  "suppressed",
  "failed",
] as const satisfies readonly TransactionalEmailJobStatus[];

/** 送信失敗として終了する status の部分集合。 */
export const EMAIL_JOB_FAILURE_STATUSES = [
  "failed",
  "suppressed",
] as const satisfies readonly TransactionalEmailJobStatus[];

export const EMAIL_SUPPRESSION_REASONS = ["bounce", "complaint", "provider_suppressed"] as const;

export type EmailSuppressionReason = (typeof EMAIL_SUPPRESSION_REASONS)[number];

export const EMAIL_WEBHOOK_EVENT_TYPES = [
  "email.sent",
  "email.delivered",
  "email.delivery_delayed",
  "email.complained",
  "email.bounced",
  "email.failed",
  "email.suppressed",
] as const;

export type EmailWebhookEventType = (typeof EMAIL_WEBHOOK_EVENT_TYPES)[number];
