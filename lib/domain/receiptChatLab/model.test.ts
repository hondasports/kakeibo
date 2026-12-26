import { describe, expect, it } from "vitest";
import { applyChatTurn, registrationIssue, type LabReceipt } from "./model";

const receipt: LabReceipt = {
  shopName: "若葉ストア",
  date: "2026-12-26",
  totalYen: 864,
  taxNeedsReview: false,
  items: [
    { name: "食パン", amountYen: 324, category: null, memo: null },
    { name: "キッチンペーパー", amountYen: 540, category: "日用品", memo: null },
  ],
};

describe("試作チャットの登録ゲート", () => {
  it("カテゴリとメモを同じターンで更新し、店名・明細金額・合計を保持する", () => {
    const result = applyChatTurn(receipt, {
      kind: "update",
      message: "反映しました。",
      edits: [{ itemNumber: 1, category: "食費", memo: "朝ごはん用", clearMemo: false }],
    });
    expect(result).toMatchObject({
      kind: "update",
      receipt: {
        ...receipt,
        items: [{ ...receipt.items[0], category: "食費", memo: "朝ごはん用" }, receipt.items[1]],
      },
    });
  });

  it("曖昧な回答や範囲外の対象がある修正は、他の修正も含めて適用しない", () => {
    const edits = [{ itemNumber: 1, category: "食費", memo: null, clearMemo: false }];
    for (const turn of [
      { kind: "clarify", message: "どの明細ですか？", edits },
      {
        kind: "update",
        message: "変更しました",
        edits: [...edits, { ...edits[0], itemNumber: 3 }],
      },
      { kind: "update", message: "変更しました", edits: [...edits, ...edits] },
    ] as const) {
      expect(applyChatTurn(receipt, { ...turn, edits: [...turn.edits] }).kind).toBe("clarify");
    }
    expect(receipt.items[0].category).toBeNull();
  });

  it("メモの削除を変更なしと区別し、カテゴリ変更と同時にも単独でも適用する", () => {
    const withMemo = {
      ...receipt,
      items: [
        { ...receipt.items[0], memo: "朝ごはん用" },
        { ...receipt.items[1], memo: "特売" },
      ],
    };
    const both = applyChatTurn(withMemo, {
      kind: "update",
      message: "変更しました。",
      edits: [{ itemNumber: 1, category: "その他", memo: null, clearMemo: true }],
    });
    expect(both).toMatchObject({
      kind: "update",
      receipt: { items: [{ category: "その他", memo: null }, { memo: "特売" }] },
    });
    const clearOnly = applyChatTurn(withMemo, {
      kind: "update",
      message: "メモを消しました。",
      edits: [{ itemNumber: 2, category: null, memo: null, clearMemo: true }],
    });
    expect(clearOnly).toMatchObject({
      kind: "update",
      receipt: { items: [{ memo: "朝ごはん用" }, { category: "日用品", memo: null }] },
    });
  });

  it("メモの削除と書き換えを同時に指定した修正は適用しない", () => {
    const result = applyChatTurn(receipt, {
      kind: "update",
      message: "変更しました。",
      edits: [{ itemNumber: 1, category: "食費", memo: "朝ごはん用", clearMemo: true }],
    });
    expect(result.kind).toBe("clarify");
  });

  it("必須情報不足・明細と支払額の不一致・税の未確認をそれぞれ止める", () => {
    const complete = {
      ...receipt,
      items: [{ ...receipt.items[0], category: "食費" }, receipt.items[1]],
    };
    expect(registrationIssue(complete)).toBeNull();
    expect(registrationIssue(receipt)).toContain("カテゴリ");
    expect(registrationIssue({ ...complete, shopName: "" })).toContain("店名");
    expect(registrationIssue({ ...complete, date: "" })).toContain("購入日");
    expect(registrationIssue({ ...complete, totalYen: 865 })).toContain("明細");
    expect(registrationIssue({ ...complete, taxNeedsReview: true })).toContain("税");
  });
});
