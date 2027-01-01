/**
 * LINE webhook payload の解析ルール（純粋関数）。
 * Convex validator は convex/lineWebhook/model.ts が保持する。
 */
import { MAX_LINE_MESSAGE_ID_LENGTH } from "../lineMessaging/limits";

/** LINE webhook から受理するイベント種別の全値。schema・API validator はこの並びに合わせる。 */
export const LINE_WEBHOOK_EVENT_TYPES = [
  "text",
  "image",
  "postback",
  "follow",
  "unfollow",
] as const;

/** LINE webhook から受理するイベント種別。 */
export type LineWebhookEventType = (typeof LINE_WEBHOOK_EVENT_TYPES)[number];

export type LineWebhookEventInput = {
  webhookEventId: string;
  eventType: LineWebhookEventType;
  lineUserId: string;
  replyToken?: string;
  messageId?: string;
  messageText?: string;
  postbackData?: string;
  eventTimestamp?: number;
};

export const MAX_EVENTS_PER_REQUEST = 20;
const MAX_EVENT_ID_LENGTH = 256;
const MAX_LINE_USER_ID_LENGTH = 256;
const MAX_REPLY_TOKEN_LENGTH = 2048;
const MAX_MESSAGE_TEXT_LENGTH = 10_000;
const MAX_POSTBACK_DATA_LENGTH = 10_000;

export class LineWebhookPayloadError extends Error {
  constructor() {
    super("Invalid LINE webhook payload");
    this.name = "LineWebhookPayloadError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readRequiredString(value: unknown, maxLength: number): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maxLength ||
    value.trim().length === 0
  ) {
    throw new LineWebhookPayloadError();
  }
  return value;
}

function readOptionalString(value: unknown, maxLength: number): string | undefined {
  if (value === undefined) return undefined;
  return readRequiredString(value, maxLength);
}

function readOptionalTimestamp(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new LineWebhookPayloadError();
  }
  return value;
}

function readSourceUserId(event: Record<string, unknown>): string | null {
  const source = event.source;
  if (!isRecord(source)) throw new LineWebhookPayloadError();
  const sourceType = readRequiredString(source.type, 16);
  if (sourceType !== "user" && sourceType !== "group" && sourceType !== "room") {
    throw new LineWebhookPayloadError();
  }
  // kakeiboのLINE連携は1:1のuser sourceだけを対象にする。
  // group/roomはuserIdが省略される正当なpayloadがあるため、payload全体を400にせず無視する。
  if (sourceType !== "user") return null;
  return readRequiredString(source.userId, MAX_LINE_USER_ID_LENGTH);
}

function readReplyToken(event: Record<string, unknown>): string | undefined {
  return readOptionalString(event.replyToken, MAX_REPLY_TOKEN_LENGTH);
}

type LineWebhookEventBase = {
  webhookEventId: string;
  eventTimestamp?: number;
};

/** LINEイベント共通の識別子と発生時刻を読み取る。 */
function readEventBase(event: Record<string, unknown>): LineWebhookEventBase {
  return {
    webhookEventId: readRequiredString(event.webhookEventId, MAX_EVENT_ID_LENGTH),
    eventTimestamp: readOptionalTimestamp(event.timestamp),
  };
}

/** テキストメッセージイベントを読み取る。 */
function parseTextMessageEvent({
  base,
  event,
  lineUserId,
  messageId,
  replyToken,
}: {
  base: LineWebhookEventBase;
  event: Record<string, unknown> & { message: Record<string, unknown> };
  lineUserId: string;
  messageId: string;
  replyToken: string | undefined;
}): LineWebhookEventInput | null {
  const text = event.message.text;
  // 空白だけの本文は、型・長さの検証を通したうえで、スタンプと同じくイベント単位で無視する。
  // 型不一致や長すぎる値まで無視すると、壊れたpayloadを受理する範囲が広がる。
  if (typeof text === "string" && text.length <= MAX_MESSAGE_TEXT_LENGTH && text.trim() === "") {
    return null;
  }
  const messageText = readRequiredString(text, MAX_MESSAGE_TEXT_LENGTH);
  return {
    webhookEventId: base.webhookEventId,
    eventType: "text",
    lineUserId,
    ...(replyToken === undefined ? {} : { replyToken }),
    messageId,
    messageText,
    ...(base.eventTimestamp === undefined ? {} : { eventTimestamp: base.eventTimestamp }),
  };
}

/** 画像メッセージイベントを読み取る。 */
function parseImageMessageEvent({
  base,
  lineUserId,
  messageId,
  replyToken,
}: {
  base: LineWebhookEventBase;
  lineUserId: string;
  messageId: string;
  replyToken: string | undefined;
}): LineWebhookEventInput {
  return {
    webhookEventId: base.webhookEventId,
    eventType: "image",
    lineUserId,
    ...(replyToken === undefined ? {} : { replyToken }),
    messageId,
    ...(base.eventTimestamp === undefined ? {} : { eventTimestamp: base.eventTimestamp }),
  };
}

/** メッセージイベントを種別に応じて読み取る。 */
function parseMessageEvent(
  event: Record<string, unknown>,
  base: LineWebhookEventBase,
): LineWebhookEventInput | null {
  const lineUserId = readSourceUserId(event);
  if (lineUserId === null) return null;
  if (!isRecord(event.message)) throw new LineWebhookPayloadError();
  const messageType = readRequiredString(event.message.type, 32);
  const messageId = readRequiredString(event.message.id, MAX_LINE_MESSAGE_ID_LENGTH);
  const replyToken = readReplyToken(event);
  const messageEvent = event as Record<string, unknown> & { message: Record<string, unknown> };

  if (messageType === "text") {
    return parseTextMessageEvent({ base, event: messageEvent, lineUserId, messageId, replyToken });
  }
  if (messageType === "image") {
    return parseImageMessageEvent({ base, lineUserId, messageId, replyToken });
  }

  // video/audio/file/locationなど、今回のスコープ外のmessageは安全に無視する。
  return null;
}

/** postbackイベントを読み取る。 */
function parsePostbackEvent(
  event: Record<string, unknown>,
  base: LineWebhookEventBase,
): LineWebhookEventInput | null {
  const lineUserId = readSourceUserId(event);
  if (lineUserId === null) return null;
  if (!isRecord(event.postback)) throw new LineWebhookPayloadError();
  const replyToken = readReplyToken(event);
  const postbackData = readRequiredString(event.postback.data, MAX_POSTBACK_DATA_LENGTH);
  return {
    webhookEventId: base.webhookEventId,
    eventType: "postback",
    lineUserId,
    ...(replyToken === undefined ? {} : { replyToken }),
    postbackData,
    ...(base.eventTimestamp === undefined ? {} : { eventTimestamp: base.eventTimestamp }),
  };
}

/** follow / unfollowイベントを読み取る。 */
function parseFollowEvent(
  event: Record<string, unknown>,
  base: LineWebhookEventBase,
  eventType: "follow" | "unfollow",
): LineWebhookEventInput | null {
  const lineUserId = readSourceUserId(event);
  if (lineUserId === null) return null;
  const replyToken = readReplyToken(event);
  return {
    webhookEventId: base.webhookEventId,
    eventType,
    lineUserId,
    ...(replyToken === undefined ? {} : { replyToken }),
    ...(base.eventTimestamp === undefined ? {} : { eventTimestamp: base.eventTimestamp }),
  };
}

/** LINEイベント1件を種別に応じて読み取る。 */
function parseEvent(event: unknown): LineWebhookEventInput | null {
  if (!isRecord(event)) throw new LineWebhookPayloadError();
  const base = readEventBase(event);
  const eventType = readRequiredString(event.type, 64);

  if (eventType === "message") return parseMessageEvent(event, base);
  if (eventType === "postback") return parsePostbackEvent(event, base);
  if (eventType === "follow" || eventType === "unfollow") {
    return parseFollowEvent(event, base, eventType);
  }

  // join/leave/unsendなど、後続Issueの対象外イベントはackだけして無視する。
  return null;
}

export function parseLineWebhookPayload(payload: unknown): LineWebhookEventInput[] {
  if (!isRecord(payload) || !Array.isArray(payload.events)) {
    throw new LineWebhookPayloadError();
  }
  if (payload.events.length > MAX_EVENTS_PER_REQUEST) {
    throw new LineWebhookPayloadError();
  }
  return payload.events.flatMap((event) => {
    const parsed = parseEvent(event);
    return parsed ? [parsed] : [];
  });
}
