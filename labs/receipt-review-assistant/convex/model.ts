import { createOpenAI } from "@ai-sdk/openai";
import { mockModel } from "@convex-dev/agent";

type StubModelArgs = NonNullable<Parameters<typeof mockModel>[0]>;
type StubGenerate = NonNullable<StubModelArgs["doGenerate"]>;
type StubGenerateOptions = Parameters<StubGenerate>[0];

const STUB_USAGE = {
  inputTokens: { total: 40, noCache: 40, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 12, text: 12, reasoning: 0 },
};

function promptText(prompt: StubGenerateOptions["prompt"]): string {
  return prompt
    .map((message) => {
      if (typeof message.content === "string") return message.content;
      return message.content.map((part) => ("text" in part ? part.text : "")).join(" ");
    })
    .join("\n");
}

function latestUserText(prompt: StubGenerateOptions["prompt"]): string {
  const message = [...prompt].reverse().find((entry) => entry.role === "user");
  if (!message) return "";
  if (typeof message.content === "string") return message.content;
  return message.content.map((part) => ("text" in part ? part.text : "")).join(" ");
}

function jsonAfter<T>(prompt: string, label: string): T | undefined {
  const line = [...prompt.split("\n")].reverse().find((entry) => entry.startsWith(`${label}: `));
  if (!line) return undefined;
  try {
    return JSON.parse(line.slice(label.length + 2)) as T;
  } catch {
    return undefined;
  }
}

function fixedStubGenerate(options: StubGenerateOptions) {
  const fullPrompt = promptText(options.prompt);
  const latest = options.prompt.at(-1);
  if (latest?.role === "tool") {
    const parts = Array.isArray(latest.content) ? latest.content : [];
    const lastPart = parts.at(-1) as
      | {
          toolName?: string;
          output?: { value?: Record<string, unknown> };
          result?: Record<string, unknown>;
        }
      | undefined;
    const toolName = lastPart?.toolName;
    const payload = (lastPart?.output?.value ?? lastPart?.result ?? {}) as Record<string, unknown>;
    let text = "変更案を用意したで。画面で内容を確認してな。";
    if (toolName === "ask") {
      text =
        typeof payload.text === "string" && payload.text.trim()
          ? payload.text
          : "どの明細をどう直したいか、もう少し教えてな。";
    } else if (toolName === "requestConfirmation") {
      text = payload.requested
        ? "登録できる状態やで。内容を確認してから下の登録ボタンを押してな。"
        : "まだ確認が必要な項目が残ってるで。画面の案内を確認してな。";
    } else if (
      (toolName === "proposeChanges" || toolName === "undoChanges") &&
      payload.saved === false
    ) {
      text = "その変更案は今の状態と合わへんかったわ。画面で最新の内容を確認してな。";
    }
    return Promise.resolve({
      content: [{ type: "text" as const, text }],
      finishReason: { unified: "stop" as const, raw: "stop" },
      usage: STUB_USAGE,
      warnings: [],
    });
  }

  const message = latestUserText(options.prompt);
  const draft = jsonAfter<{ items: Array<{ id: string; itemName: string }> }>(
    fullPrompt,
    "関連下書き",
  );
  const question = jsonAfter<{ itemId?: string; field?: string; reason?: string } | null>(
    fullPrompt,
    "現在の質問",
  );
  const itemFor = (needle: string) => draft?.items.find((item) => item.itemName.includes(needle));
  const commands: Array<Record<string, unknown>> = [];

  if (
    question?.reason === "multiple_categories" &&
    /^(はい|そう|そうです)[。！!]?$/u.test(message.trim())
  ) {
    return Promise.resolve({
      content: [
        {
          type: "tool-call" as const,
          toolCallId: "fixture-ask-multi-category",
          toolName: "ask",
          input: JSON.stringify({
            text: "複数カテゴリの承認は本人操作が必要やで。画面の「複数カテゴリで登録することを承認する」ボタンを押してな。",
          }),
        },
      ],
      finishReason: { unified: "tool-calls" as const, raw: "tool_calls" },
      usage: STUB_USAGE,
      warnings: [],
    });
  }

  if (/登録して|確認へ|登録確認/.test(message)) {
    return Promise.resolve({
      content: [
        {
          type: "tool-call" as const,
          toolCallId: "fixture-confirm",
          toolName: "requestConfirmation",
          input: "{}",
        },
      ],
      finishReason: { unified: "tool-calls" as const, raw: "tool_calls" },
      usage: STUB_USAGE,
      warnings: [],
    });
  }

  const bread = itemFor("パン");
  if (bread && /食費/.test(message)) {
    commands.push({ type: "set_item", itemId: bread.id, field: "categoryId", value: "food" });
    const memo = message
      .match(/(?:メモ|備考)(?:して|は|を)?\s*[「『]?(.+?)(?:とメモ|$)/)?.[1]
      ?.trim();
    const breakfast = /朝ごはん/.test(message) ? "朝ごはん用" : memo;
    if (breakfast)
      commands.push({ type: "set_item", itemId: bread.id, field: "memo", value: breakfast });
  }

  const detergent = itemFor("洗剤");
  if (
    detergent &&
    /日用品|はい|そう/.test(message) &&
    (question?.itemId === detergent.id || /洗剤|日用品/.test(message))
  ) {
    commands.push({
      type: "set_item",
      itemId: detergent.id,
      field: "categoryId",
      value: "household",
    });
  }

  const milk = itemFor("牛乳");
  const amountMatch = message.match(/(?:牛乳|ミルク).*?(\d[\d,]*)\s*円/);
  if (milk && amountMatch) {
    commands.push({
      type: "set_item",
      itemId: milk.id,
      field: "amountYen",
      value: Number(amountMatch[1].replaceAll(",", "")),
    });
  }

  if (commands.length > 0) {
    return Promise.resolve({
      content: [
        {
          type: "tool-call" as const,
          toolCallId: "fixture-proposal",
          toolName: "proposeChanges",
          input: JSON.stringify({ changes: commands }),
        },
      ],
      finishReason: { unified: "tool-calls" as const, raw: "tool_calls" },
      usage: STUB_USAGE,
      warnings: [],
    });
  }

  const questionText =
    question?.itemId === detergent?.id
      ? "洗剤のカテゴリを日用品にしてええ？"
      : "どの明細をどう直したいか、もう少し教えてな。";
  return Promise.resolve({
    content: [
      {
        type: "tool-call" as const,
        toolCallId: "fixture-question",
        toolName: "ask",
        input: JSON.stringify({ text: questionText }),
      },
    ],
    finishReason: { unified: "tool-calls" as const, raw: "tool_calls" },
    usage: STUB_USAGE,
    warnings: [],
  });
}

/** Returns no model unless the Lab server is explicitly enabled. */
export function getReceiptReviewModel(
  env: Record<string, string | undefined> = process.env,
): ReturnType<typeof mockModel> | null {
  if (env.RECEIPT_ASSISTANT_LAB_ENABLED !== "true") return null;

  if (env.RECEIPT_ASSISTANT_LAB_MODEL === "openai") {
    const apiKey = env.RECEIPT_ASSISTANT_LAB_OPENAI_API_KEY;
    if (!apiKey) return null;
    return createOpenAI({ apiKey })("gpt-4o-mini");
  }

  if (env.RECEIPT_ASSISTANT_LAB_MODEL === "stub-fail") {
    return mockModel({ fail: true });
  }

  if (env.RECEIPT_ASSISTANT_LAB_MODEL === "stub" || !env.RECEIPT_ASSISTANT_LAB_MODEL) {
    return mockModel({ doGenerate: fixedStubGenerate });
  }

  return null;
}
