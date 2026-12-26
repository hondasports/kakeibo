// @vitest-environment edge-runtime

import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexTestModules } from "../test.setup";
import { registrationIssue } from "../../lib/domain/receiptChatLab/model";

const imageDataUrl = "data:image/png;base64,iVBORw0KGgo=";
const lab = api.receiptChatLab.chat;
const identity = { subject: "receipt-chat-tester", issuer: "https://issuer.example" };
const turnRequest = {
  message: "パンは食費にして、朝ごはん用ってメモして",
  items: [{ name: "食パン", amountYen: 324, category: null, memo: null }],
  context: [],
};

function modelResponse(output: unknown) {
  return new Response(
    JSON.stringify({
      status: "completed",
      output: [
        { type: "message", content: [{ type: "output_text", text: JSON.stringify(output) }] },
      ],
    }),
  );
}

const confidence = { shopName: 1, date: 1, amountYen: 1 };
const extraction = {
  shopName: "若葉ストア",
  date: "2026-12-26",
  amountYen: 864,
  documentType: "receipt",
  confidence,
  warnings: [],
  rawObservations: [
    {
      rawText: "食パン 324円",
      amountText: "324円",
      amountYen: 324,
      lineRoleCandidates: ["item"],
      roleConfidence: 1,
      explicitlyPrinted: true,
      sourceLineIndex: 0,
    },
    {
      rawText: "キッチンペーパー 540円",
      amountText: "540円",
      amountYen: 540,
      lineRoleCandidates: ["item"],
      roleConfidence: 1,
      explicitlyPrinted: true,
      sourceLineIndex: 1,
    },
    {
      rawText: "合計 864円",
      amountText: "864円",
      amountYen: 864,
      lineRoleCandidates: ["total"],
      roleConfidence: 1,
      explicitlyPrinted: true,
      sourceLineIndex: 2,
    },
  ],
  items: [
    {
      itemName: "食パン",
      printedAmountYen: 324,
      amountBasis: "tax_included",
      taxRatePercent: 8,
      categoryName: "食費",
    },
    {
      itemName: "キッチンペーパー",
      printedAmountYen: 540,
      amountBasis: "tax_included",
      taxRatePercent: 10,
      categoryName: "日用品",
    },
  ],
  taxSummaries: [
    {
      taxRatePercent: 8,
      taxMode: "included",
      taxableAmountYen: 324,
      taxableAmountBasis: "tax_included",
      taxYen: 24,
      taxIncludedAmountYen: 324,
      roundingMethod: "floor",
      confidence: {},
    },
    {
      taxRatePercent: 10,
      taxMode: "included",
      taxableAmountYen: 540,
      taxableAmountBasis: "tax_included",
      taxYen: 49,
      taxIncludedAmountYen: 540,
      roundingMethod: "floor",
      confidence: {},
    },
  ],
};

beforeEach(() => {
  vi.stubEnv("APP_ENV", "development");
  vi.stubEnv("APP_DISPLAY_ENV", "development");
  vi.stubEnv("RECEIPT_CHAT_LAB_OPENAI_API_KEY", "fake-lab-key");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("試作チャット専用アクション", () => {
  it("未認証・本番・Preview・キー未設定・不正画像ではモデルを呼ばない", async () => {
    const fetchModel = vi.fn();
    vi.stubGlobal("fetch", fetchModel);
    const t = convexTest(schema, convexTestModules);
    await expect(t.action(lab.readImage, { imageDataUrl })).rejects.toThrow(/Not authenticated/);
    await expect(t.action(lab.respond, turnRequest)).rejects.toThrow(/Not authenticated/);
    const caller = t.withIdentity(identity);
    await expect(
      caller.action(lab.readImage, { imageDataUrl: "data:text/html;base64,AAAA" }),
    ).rejects.toThrow(/画像形式/);
    vi.stubEnv("APP_DISPLAY_ENV", "preview");
    await expect(caller.action(lab.readImage, { imageDataUrl })).rejects.toThrow(/開発環境/);
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("APP_DISPLAY_ENV", "development");
    await expect(caller.action(lab.respond, turnRequest)).rejects.toThrow(/開発環境/);
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("RECEIPT_CHAT_LAB_OPENAI_API_KEY", "");
    await expect(caller.action(lab.respond, turnRequest)).rejects.toThrow(/設定されていません/);
    expect(fetchModel).not.toHaveBeenCalled();
  });

  it("画像を送り、税込明細を照合して試作に返し、家計データを作らない", async () => {
    const fetchModel = vi.fn().mockImplementation(() => modelResponse(extraction));
    vi.stubGlobal("fetch", fetchModel);
    const t = convexTest(schema, convexTestModules);
    const receipt = await t.withIdentity(identity).action(lab.readImage, { imageDataUrl });
    expect(receipt).toMatchObject({
      totalYen: 864,
      items: [
        { name: "食パン", amountYen: 324 },
        { name: "キッチンペーパー", amountYen: 540 },
      ],
    });
    expect(registrationIssue(receipt)).toBeNull();
    const requestBody = JSON.parse(fetchModel.mock.calls[0][1].body);
    expect(requestBody.store).toBe(false);
    expect(requestBody.input[0].content[0]).toMatchObject({
      type: "input_image",
      image_url: imageDataUrl,
    });
    await t.run(async ({ db }) => {
      expect(await db.query("receiptAnalysisImageJobs").first()).toBeNull();
      expect(await db.query("aiExpenseDrafts").first()).toBeNull();
      expect(await db.query("expenseEntries").first()).toBeNull();
      expect(await db.query("receipts").first()).toBeNull();
    });
  });

  it("文章と対象明細を送り、スキーマ外のモデル応答を拒否する", async () => {
    const fetchModel = vi
      .fn()
      .mockResolvedValue(modelResponse({ kind: "registered", message: "登録しました", edits: [] }));
    vi.stubGlobal("fetch", fetchModel);
    const caller = convexTest(schema, convexTestModules).withIdentity(identity);
    await expect(caller.action(lab.respond, turnRequest)).rejects.toThrow(/返事を読み取れません/);
    const requestBody = JSON.parse(fetchModel.mock.calls[0][1].body);
    expect(JSON.parse(requestBody.input)).toEqual({
      ...turnRequest,
      items: [{ ...turnRequest.items[0], itemNumber: 1 }],
    });
    expect(requestBody.store).toBe(false);
  });
});
