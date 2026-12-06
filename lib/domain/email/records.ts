import type {
  EmailSuppressionReason,
  EmailWebhookEventType,
  TransactionalEmailJobStatus,
  TransactionalEmailType,
} from "./model";

export type TransactionalEmailJobRecord = {
  id: string;
  creationTime?: number;
  templateType: TransactionalEmailType;
  payloadJson: string;
  recipientEmail: string;
  normalizedRecipientEmail: string;
  subject: string;
  businessDedupeKey?: string;
  /** 招待メールの、同一招待内でのコミット順。招待メール以外や既存データには無い。 */
  invitationJobSequence?: number;
  /** 送信中に取り消しが確定した時刻。状態はprocessingのままだが、再試行はしない。 */
  cancelRequestedAt?: number;
  recipientUserId?: string;
  html?: string;
  text?: string;
  provider: string;
  status: TransactionalEmailJobStatus;
  providerMessageId?: string;
  lastProviderEventAt?: number;
  lastVerifiedProviderEventAt?: number;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt?: number;
  errorMessage?: string;
  errorCode?: string;
  createdAt: number;
  updatedAt: number;
};

export type EmailSuppressionRecord = {
  id: string;
  creationTime?: number;
  email: string;
  normalizedEmail: string;
  reason: EmailSuppressionReason;
  source?: string;
  providerMessageId?: string;
  createdAt: number;
  updatedAt: number;
};

export type EmailWebhookEventRecord = {
  id: string;
  creationTime?: number;
  svixId: string;
  provider: string;
  eventType: EmailWebhookEventType;
  providerMessageId?: string;
  recipientEmail?: string;
  payloadJson: string;
  eventCreatedAt?: number;
  appliedAt?: number;
  processedAt: number;
  createdAt: number;
};
