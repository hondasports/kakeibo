/**
 * LINEサマリー返信に付けるクイックリプライ。
 * 家計金額は含めず、既存テキストコマンドとWeb URIだけをallowlistする。
 */

import { LINE_SUMMARY_COMMANDS, type LineSummaryCommandKey } from "./commandDefinitions";

const LINE_QUICK_REPLY_WEB_LABEL = "Webで見る";
const LINE_QUICK_REPLY_MAX_ITEMS = 13;
const LINE_QUICK_REPLY_LABEL_MAX_LENGTH = 20;

export const LINE_REPLY_KINDS = [
  "unlinked",
  "unavailable",
  "no_group",
  "unresolved",
  "help",
  "week_summary",
  "week_expense",
  "week_income",
  "week_categories",
  "week_trend",
  "category_lookup",
  "receipt_guide",
] as const;

export type LineReplyKind = (typeof LINE_REPLY_KINDS)[number];

export type LineQuickReplyAction =
  | { type: "message"; label: string; text: string }
  | { type: "uri"; label: string; uri: string };

function commandAction(key: LineSummaryCommandKey): LineQuickReplyAction {
  const { label, text } = LINE_SUMMARY_COMMANDS[key];
  return { type: "message", label, text };
}

function webAction(webUrl: string): LineQuickReplyAction {
  return { type: "uri", label: LINE_QUICK_REPLY_WEB_LABEL, uri: webUrl };
}

export function buildLineQuickReplyActions(
  kind: LineReplyKind,
  webUrl: string,
): LineQuickReplyAction[] {
  if (kind === "unlinked" || kind === "unavailable") return [];

  const web = webAction(webUrl);
  const expense = commandAction("week_expense");
  const income = commandAction("week_income");
  const categories = commandAction("week_categories");
  const trend = commandAction("week_trend");
  const summary = commandAction("week_summary");
  const receipt = commandAction("receipt_guide");

  switch (kind) {
    case "week_summary":
      return [expense, income, categories, trend, receipt, web];
    case "week_expense":
      return [categories, trend, web];
    case "week_income":
      return [expense, categories, web];
    case "week_categories":
      return [expense, trend, web];
    case "week_trend":
      return [summary, expense, web];
    case "category_lookup":
      return [categories, expense, web];
    case "receipt_guide":
      return [web];
    case "no_group":
    case "unresolved":
      return [web];
    case "help":
      return [summary, expense, income, categories, trend, receipt, web];
  }
}

function isAllowedLineQuickReplyAction(
  action: LineQuickReplyAction,
  allowedWebUrl: string,
): boolean {
  if (action.label.length === 0 || action.label.length > LINE_QUICK_REPLY_LABEL_MAX_LENGTH) {
    return false;
  }
  if (action.type === "message") {
    return action.text.length > 0 && action.text.length <= 300;
  }
  return action.uri === allowedWebUrl && allowedWebUrl.length > 0;
}

type LineQuickReplyPayloadItem =
  | {
      type: "action";
      action: { type: "message"; label: string; text: string };
    }
  | {
      type: "action";
      action: { type: "uri"; label: string; uri: string };
    };

export function toLineQuickReplyPayload(
  actions: LineQuickReplyAction[],
  allowedWebUrl: string,
): { items: LineQuickReplyPayloadItem[] } | undefined {
  const items: LineQuickReplyPayloadItem[] = actions
    .filter((action) => isAllowedLineQuickReplyAction(action, allowedWebUrl))
    .slice(0, LINE_QUICK_REPLY_MAX_ITEMS)
    .map((action) =>
      action.type === "message"
        ? {
            type: "action",
            action: { type: "message", label: action.label, text: action.text },
          }
        : {
            type: "action",
            action: { type: "uri", label: action.label, uri: action.uri },
          },
    );
  if (items.length === 0) return undefined;
  return { items };
}
