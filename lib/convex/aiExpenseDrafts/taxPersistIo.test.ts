import { describe, expect, it, vi } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import { GROUP_ID, DRAFT_ID, CAT_ID, createInMemoryMutationCtx } from "./testHelpers";
import { updateDraftItemTaxOverridesHandler } from "./updateItemTaxOverrides";
import { persistDraftTaxInterpretation } from "./persistTaxInterpretation";
import {
  applyReceiptTaxSettingsMutationHandler,
  updateDraftItemTaxOverridesMutationHandler,
  updateForReviewHandler,
} from "../../../convex/aiExpenseDrafts/mutations";

const draftSeed = {
  _id: DRAFT_ID,
  groupId: GROUP_ID,
  status: "needs_review" as const,
  sourceType: "image_upload" as const,
  documentType: "receipt" as const,
  shopName: "テスト店",
  date: "2026-10-14",
  amountYen: 4810,
  categoryId: CAT_ID,
  confidence: { shopName: 1, date: 1, amountYen: 1, categoryId: 1 },
  warnings: [] as string[],
  reviewReasons: ["user_confirmation_required" as const],
  taxSummaries: [],
  createdAt: 0,
  updatedAt: 0,
};

const itemSeeds = [
  {
    _id: "item-1",
    groupId: GROUP_ID,
    draftId: DRAFT_ID,
    itemName: "商品A",
    printedAmountYen: 2410,
    amountYen: 2410,
    amountBasis: "tax_included" as const,
    taxRatePercent: 8 as const,
    taxResolutionStatus: "unresolved" as const,
    taxResolutionSource: "single_summary" as const,
    categoryId: CAT_ID,
    confidence: {},
    createdAt: 0,
    updatedAt: 0,
  },
  {
    _id: "item-2",
    groupId: GROUP_ID,
    draftId: DRAFT_ID,
    itemName: "商品B",
    printedAmountYen: 2400,
    amountYen: 2400,
    amountBasis: "tax_included" as const,
    taxRatePercent: 8 as const,
    taxResolutionStatus: "unresolved" as const,
    taxResolutionSource: "single_summary" as const,
    categoryId: CAT_ID,
    confidence: {},
    createdAt: 0,
    updatedAt: 0,
  },
];

function getCallsFor(ctx: { db: { get: unknown } }, id: string) {
  return vi
    .mocked(ctx.db.get as (...args: unknown[]) => unknown)
    .mock.calls.filter((call) => call[0] === id);
}

function itemReadCalls(ctx: { db: { query: unknown } }) {
  return vi
    .mocked(ctx.db.query as (...args: unknown[]) => unknown)
    .mock.calls.filter((call) => call[0] === "aiExpenseDraftItems");
}

function patchIds(ctx: { db: { patch: unknown } }) {
  return vi
    .mocked(ctx.db.patch as (...args: unknown[]) => unknown)
    .mock.calls.map((call) => call[0]);
}

describe("税再解釈系mutationのDatabase I/O", () => {
  it.each(["missing", "other"])(
    "税設定の入口は %s の下書きを同じエラーで拒否する",
    async (kind) => {
      for (const invoke of [
        (ctx: Parameters<typeof applyReceiptTaxSettingsMutationHandler>[0]) =>
          applyReceiptTaxSettingsMutationHandler(ctx, { draftId: DRAFT_ID }),
        (ctx: Parameters<typeof updateDraftItemTaxOverridesMutationHandler>[0]) =>
          updateDraftItemTaxOverridesMutationHandler(ctx, {
            draftId: DRAFT_ID,
            itemId: "item-1" as Id<"aiExpenseDraftItems">,
            taxRatePercent: 10,
          }),
      ]) {
        const { ctx } = createInMemoryMutationCtx({
          draft: { ...draftSeed, groupId: kind === "other" ? "other-group" : GROUP_ID },
          items: itemSeeds,
        });
        if (kind === "missing") vi.mocked(ctx.db.get).mockResolvedValue(null);
        await expect(invoke(ctx)).rejects.toMatchObject({ data: "AI expense draft not found" });
        expect(itemReadCalls(ctx)).toHaveLength(0);
        expect(ctx.db.patch).not.toHaveBeenCalled();
      }
    },
  );

  it.each(["missing", "other"])(
    "%s の下書きは同じエラーで拒否し、明細取得・書き込みしない",
    async (kind) => {
      const { ctx } = createInMemoryMutationCtx({
        draft: { ...draftSeed, groupId: kind === "other" ? "other-group" : GROUP_ID },
        items: itemSeeds,
      });
      if (kind === "missing") vi.mocked(ctx.db.get).mockResolvedValue(null);
      await expect(
        persistDraftTaxInterpretation(ctx, { draftId: DRAFT_ID, groupId: GROUP_ID }),
      ).rejects.toMatchObject({ data: "AI expense draft not found" });
      expect(itemReadCalls(ctx)).toHaveLength(0);
      expect(ctx.db.patch).not.toHaveBeenCalled();
    },
  );

  it("updateDraftItemTaxOverrides は下書きを1回・明細一覧を2回読む", async () => {
    const { ctx, getItems } = createInMemoryMutationCtx({
      draft: { ...draftSeed },
      items: itemSeeds.map((item) => ({ ...item })),
    });

    await updateDraftItemTaxOverridesHandler(
      ctx,
      {
        draftId: DRAFT_ID,
        itemId: getItems()[0]._id as Id<"aiExpenseDraftItems">,
        taxRatePercent: 10,
      },
      GROUP_ID,
    );

    expect(getCallsFor(ctx, DRAFT_ID)).toHaveLength(1);
    expect(itemReadCalls(ctx)).toHaveLength(2);
  });

  it("persistDraftTaxInterpretation は税関連フィールドが変わらない明細をpatchしない", async () => {
    const { ctx, getItems } = createInMemoryMutationCtx({
      draft: { ...draftSeed },
      items: itemSeeds.map((item) => ({ ...item })),
    });
    const args = { draftId: DRAFT_ID, groupId: GROUP_ID };

    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(1_000);
    let result: Awaited<ReturnType<typeof persistDraftTaxInterpretation>>;
    try {
      await persistDraftTaxInterpretation(ctx, args);
      vi.mocked(ctx.db.patch).mockClear();

      nowSpy.mockReturnValue(2_000);
      result = await persistDraftTaxInterpretation(ctx, args);
    } finally {
      nowSpy.mockRestore();
    }

    expect(patchIds(ctx).filter((id) => id !== DRAFT_ID)).toHaveLength(0);
    // patch を skip した明細は、返却値の updatedAt も DB の値と一致する
    for (const item of result.items) {
      const stored = getItems().find((doc) => doc._id === item._id);
      expect(item.updatedAt).toBe(stored?.updatedAt);
    }
  });

  it("persistDraftTaxInterpretation は変わった明細だけpatchする", async () => {
    const { ctx, getItems } = createInMemoryMutationCtx({
      draft: { ...draftSeed },
      items: itemSeeds.map((item) => ({ ...item })),
    });

    await updateDraftItemTaxOverridesHandler(
      ctx,
      {
        draftId: DRAFT_ID,
        itemId: getItems()[0]._id as Id<"aiExpenseDraftItems">,
        taxRatePercent: 10,
      },
      GROUP_ID,
    );
    vi.mocked(ctx.db.patch).mockClear();

    await updateDraftItemTaxOverridesHandler(
      ctx,
      {
        draftId: DRAFT_ID,
        itemId: getItems()[0]._id as Id<"aiExpenseDraftItems">,
        taxRatePercent: 8,
      },
      GROUP_ID,
    );

    const itemPatchIds = patchIds(ctx).filter((id) => id !== DRAFT_ID);
    expect(itemPatchIds).toEqual([getItems()[0]._id]);
    expect(getItems()[1]._id).toBe("item-2");
  });
});

describe("updateForReview の明細差分更新", () => {
  const noTaxDraftSeed = {
    ...draftSeed,
    taxSummaries: undefined,
  };

  const noTaxItemSeeds = [
    {
      _id: "item-1",
      groupId: GROUP_ID,
      draftId: DRAFT_ID,
      itemName: "商品A",
      printedAmountYen: 100,
      amountYen: 100,
      lineType: "item" as const,
      categoryId: CAT_ID,
      confidence: { itemName: 1, amountYen: 1, categoryId: 1 },
      createdAt: 0,
      updatedAt: 0,
    },
    {
      _id: "item-2",
      groupId: GROUP_ID,
      draftId: DRAFT_ID,
      itemName: "商品B",
      printedAmountYen: 200,
      amountYen: 200,
      lineType: "item" as const,
      categoryId: CAT_ID,
      confidence: { itemName: 1, amountYen: 1, categoryId: 1 },
      createdAt: 0,
      updatedAt: 0,
    },
  ];

  it("変更のない明細は削除・再挿入・patchしない", async () => {
    const { ctx } = createInMemoryMutationCtx({
      draft: { ...noTaxDraftSeed, amountYen: 300 },
      items: noTaxItemSeeds.map((item) => ({ ...item })),
    });

    await updateForReviewHandler(ctx, {
      draftId: DRAFT_ID,
      documentType: "receipt",
      shopName: "テスト店",
      date: "2026-10-14",
      amountYen: 300,
      categoryId: CAT_ID,
      items: noTaxItemSeeds.map((item) => ({
        itemId: item._id as Id<"aiExpenseDraftItems">,
        itemName: item.itemName,
        amountYen: item.amountYen,
        categoryId: CAT_ID,
        confidence: { itemName: 1, amountYen: 1, categoryId: 1 },
      })),
    });

    expect(vi.mocked(ctx.db.delete)).not.toHaveBeenCalled();
    // #1766: 保存での自動登録が expenseEntries を insert するため、明細テーブルへの insert に絞って確認する
    expect(
      vi.mocked(ctx.db.insert).mock.calls.filter((call) => call[0] === "aiExpenseDraftItems"),
    ).toHaveLength(0);
    expect(patchIds(ctx).filter((id) => id !== DRAFT_ID)).toHaveLength(0);
  });

  it("変更された明細だけpatchし、消えた明細はdelete・増えた明細はinsertする", async () => {
    const { ctx } = createInMemoryMutationCtx({
      draft: { ...noTaxDraftSeed, amountYen: 350 },
      items: noTaxItemSeeds.map((item) => ({ ...item })),
    });

    await updateForReviewHandler(ctx, {
      draftId: DRAFT_ID,
      documentType: "receipt",
      shopName: "テスト店",
      date: "2026-10-14",
      amountYen: 350,
      categoryId: CAT_ID,
      items: [
        {
          itemId: "item-1" as Id<"aiExpenseDraftItems">,
          itemName: "商品A",
          amountYen: 300,
          categoryId: CAT_ID,
          confidence: { itemName: 1, amountYen: 1, categoryId: 1 },
        },
        {
          itemName: "商品C",
          amountYen: 50,
          categoryId: CAT_ID,
          confidence: { itemName: 1, amountYen: 1, categoryId: 1 },
        },
      ],
    });

    expect(patchIds(ctx)).toContain("item-1");
    expect(vi.mocked(ctx.db.delete)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(ctx.db.delete)).toHaveBeenCalledWith("item-2");
    // #1766: 保存での自動登録が expenseEntries を insert するため、明細テーブルへの insert に絞って確認する
    const itemInserts = vi
      .mocked(ctx.db.insert)
      .mock.calls.filter((call) => call[0] === "aiExpenseDraftItems");
    expect(itemInserts).toHaveLength(1);
    expect(itemInserts[0][1]).toEqual(expect.objectContaining({ itemName: "商品C" }));
  });

  it("updateForReview の読み取り回数は自動登録を含めた baseline に収まる", async () => {
    const { ctx } = createInMemoryMutationCtx({
      draft: { ...noTaxDraftSeed, amountYen: 300 },
      items: noTaxItemSeeds.map((item) => ({ ...item })),
    });

    await updateForReviewHandler(ctx, {
      draftId: DRAFT_ID,
      documentType: "receipt",
      shopName: "テスト店",
      date: "2026-10-14",
      amountYen: 300,
      categoryId: CAT_ID,
      items: noTaxItemSeeds.map((item) => ({
        itemId: item._id as Id<"aiExpenseDraftItems">,
        itemName: item.itemName,
        amountYen: item.amountYen,
        categoryId: CAT_ID,
      })),
    });

    // #1766: 確認理由の無い保存は自動登録まで進む。下書きの読み取りは
    // レビュー保存1回 + 自動登録の状態確認1回 + 登録usecase内1回 + 返却用の再読1回、
    // 明細一覧はレビュー保存2回 + 自動登録・登録usecaseの追加分になる
    expect(getCallsFor(ctx, DRAFT_ID)).toHaveLength(4);
    expect(itemReadCalls(ctx)).toHaveLength(4);
  });
});
