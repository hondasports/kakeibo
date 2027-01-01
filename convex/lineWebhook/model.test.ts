import { describe, expect, it } from "vitest";
import { LineWebhookPayloadError, MAX_EVENTS_PER_REQUEST, parseLineWebhookPayload } from "./model";

const source = { type: "user", userId: "line-user-private" };

describe("parseLineWebhookPayload", () => {
  it("メッセージIDは256文字まで許可し、空文字・空白・257文字を拒否する", () => {
    const payload = (messageId: string) => ({
      events: [
        {
          type: "message",
          webhookEventId: "event-image",
          source,
          message: { type: "image", id: messageId },
        },
      ],
    });
    expect(parseLineWebhookPayload(payload("a".repeat(256)))[0]?.messageId).toBe("a".repeat(256));
    for (const messageId of ["", " ", "a".repeat(257)]) {
      expect(() => parseLineWebhookPayload(payload(messageId))).toThrow(LineWebhookPayloadError);
    }
  });

  it("text/image/postback/follow/unfollowをallowlist済みイベントへ正規化する", () => {
    expect(
      parseLineWebhookPayload({
        events: [
          {
            type: "message",
            webhookEventId: "event-text",
            timestamp: 1_700_000_000_000,
            source,
            replyToken: "reply-text",
            message: { type: "text", id: "message-text", text: "今週の支出" },
          },
          {
            type: "message",
            webhookEventId: "event-image",
            source,
            message: { type: "image", id: "message-image" },
          },
          {
            type: "postback",
            webhookEventId: "event-postback",
            source,
            postback: { data: "action=summary" },
          },
          { type: "follow", webhookEventId: "event-follow", source },
          { type: "unfollow", webhookEventId: "event-unfollow", source },
        ],
      }),
    ).toEqual([
      {
        webhookEventId: "event-text",
        eventType: "text",
        lineUserId: "line-user-private",
        replyToken: "reply-text",
        messageId: "message-text",
        messageText: "今週の支出",
        eventTimestamp: 1_700_000_000_000,
      },
      {
        webhookEventId: "event-image",
        eventType: "image",
        lineUserId: "line-user-private",
        messageId: "message-image",
      },
      {
        webhookEventId: "event-postback",
        eventType: "postback",
        lineUserId: "line-user-private",
        postbackData: "action=summary",
      },
      {
        webhookEventId: "event-follow",
        eventType: "follow",
        lineUserId: "line-user-private",
      },
      {
        webhookEventId: "event-unfollow",
        eventType: "unfollow",
        lineUserId: "line-user-private",
      },
    ]);
  });

  it("スコープ外イベントはack対象から除外する", () => {
    expect(
      parseLineWebhookPayload({
        events: [
          {
            type: "message",
            webhookEventId: "event-video",
            source,
            message: { type: "video", id: "message-video" },
          },
          { type: "join", webhookEventId: "event-join" },
        ],
      }),
    ).toEqual([]);
  });

  it("group/room sourceは1:1連携の対象外としてpayload全体を拒否せず無視する", () => {
    expect(
      parseLineWebhookPayload({
        events: [
          { type: "follow", webhookEventId: "event-group", source: { type: "group" } },
          {
            type: "message",
            webhookEventId: "event-room",
            source: { type: "room" },
            message: { type: "text", id: "message-room", text: "対象外" },
          },
          { type: "follow", webhookEventId: "event-user", source },
        ],
      }),
    ).toEqual([
      {
        webhookEventId: "event-user",
        eventType: "follow",
        lineUserId: "line-user-private",
      },
    ]);
  });

  describe("空白だけのtext", () => {
    const textEvent = (webhookEventId: string, text: unknown, extra = {}) => ({
      type: "message",
      webhookEventId,
      source,
      replyToken: `reply-${webhookEventId}`,
      message: { type: "text", id: `message-${webhookEventId}`, text, ...extra },
    });

    it.each([
      ["空文字列", ""],
      ["半角空白", "   "],
      ["全角空白", "\u3000\u3000"],
      ["改行とタブ", "\n\r\n\t"],
    ])("%sだけのtextはそのイベントだけを無視し、正常なイベントは返す", (_label, text) => {
      expect(
        parseLineWebhookPayload({
          events: [
            textEvent("event-blank", text),
            textEvent("event-normal", "今週の支出"),
            { type: "follow", webhookEventId: "event-follow", source },
          ],
        }),
      ).toEqual([
        {
          webhookEventId: "event-normal",
          eventType: "text",
          lineUserId: "line-user-private",
          replyToken: "reply-event-normal",
          messageId: "message-event-normal",
          messageText: "今週の支出",
        },
        {
          webhookEventId: "event-follow",
          eventType: "follow",
          lineUserId: "line-user-private",
        },
      ]);
    });

    it("空白だけでも、必須IDの欠落・型の不一致・長すぎる値は全体を拒否する", () => {
      const blankWith = (event: Record<string, unknown>) => ({
        events: [event, textEvent("event-normal", "今週の支出")],
      });
      const blank = textEvent("event-blank", " ");
      const cases: Record<string, unknown>[] = [
        { ...blank, webhookEventId: undefined },
        { ...blank, message: { type: "text", text: " " } },
        { ...blank, message: { type: "text", id: "", text: " " } },
        { ...blank, message: { type: "text", id: "a".repeat(257), text: " " } },
        { ...blank, replyToken: 1 },
        { ...blank, source: { type: "user" } },
        { ...blank, message: { type: "text", id: "message-blank", text: " ".repeat(10_001) } },
      ];
      for (const event of cases) {
        expect(() => parseLineWebhookPayload(blankWith(event))).toThrow(LineWebhookPayloadError);
      }
    });

    it("textが文字列でない・キーがない・長すぎるときは、空白だけのイベントが混在していても全体を拒否する", () => {
      const blank = textEvent("event-blank", " ");
      const invalidTexts: unknown[] = [undefined, null, 1, ["a"], {}, "a".repeat(10_001)];
      for (const text of invalidTexts) {
        expect(() =>
          parseLineWebhookPayload({ events: [blank, textEvent("event-invalid", text)] }),
        ).toThrow(LineWebhookPayloadError);
      }
    });

    it("無視するイベントも21件以上の上限に数える", () => {
      const events = Array.from({ length: MAX_EVENTS_PER_REQUEST + 1 }, (_, index) =>
        textEvent(`event-${index}`, " "),
      );
      expect(() => parseLineWebhookPayload({ events })).toThrow(LineWebhookPayloadError);
      expect(parseLineWebhookPayload({ events: events.slice(0, MAX_EVENTS_PER_REQUEST) })).toEqual(
        [],
      );
    });
  });

  it.each([
    ["eventsがない", {}],
    ["event idがない", { events: [{ type: "follow", source }] }],
    [
      "source typeが不正",
      {
        events: [
          { type: "follow", webhookEventId: "id", source: { type: "bot", userId: "line-user" } },
        ],
      },
    ],
    [
      "text messageのtextがない",
      {
        events: [
          {
            type: "message",
            webhookEventId: "id",
            source,
            message: { type: "text", id: "message" },
          },
        ],
      },
    ],
    [
      "postback dataがない",
      { events: [{ type: "postback", webhookEventId: "id", source, postback: {} }] },
    ],
    [
      "event数が多すぎる",
      {
        events: Array.from({ length: MAX_EVENTS_PER_REQUEST + 1 }, (_, index) => ({
          type: "follow",
          webhookEventId: `event-${index}`,
          source,
        })),
      },
    ],
  ])("不正payloadを拒否する: %s", (_label, payload) => {
    expect(() => parseLineWebhookPayload(payload)).toThrow(LineWebhookPayloadError);
  });
});
