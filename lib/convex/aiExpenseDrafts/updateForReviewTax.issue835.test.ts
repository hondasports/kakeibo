import { resetReceiptToAiInterpretationHandler } from "./receiptDataContract";
import { buildDraftRegistrationItems } from "./reconcileExpenseEntries";
import type { Doc } from "../../../convex/_generated/dataModel";
import { describe, expect, it } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import type { MutationCtx } from "../../../convex/_generated/server";
import { updateDraftItemTaxOverridesHandler } from "./updateItemTaxOverrides";
import { updateForReviewHandler } from "../../../convex/aiExpenseDrafts/mutations";
import { GROUP_ID, DRAFT_ID, CAT_ID, StoredDoc, createInMemoryMutationCtx } from "./testHelpers";

describe("#835 保存時の税再解釈で未確定を解消する", () => {
  const resolvedItem = (overrides: Record<string, unknown>): StoredDoc => ({
    groupId: GROUP_ID,
    draftId: DRAFT_ID,
    categoryId: CAT_ID,
    amountBasis: "tax_included",
    taxRatePercent: 8,
    taxAllocationStatus: "unallocated",
    taxResolutionStatus: "resolved",
    taxResolutionSource: "item_explicit",
    confidence: { itemName: 1, amountYen: 1, categoryId: 1 },
    warnings: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  });

  const ambiguousSummary = (
    taxRatePercent: 8 | 10,
    taxableAmountYen: number,
    taxYen: number,
    taxMode: "included" | "external",
  ) => ({
    taxRatePercent,
    taxMode,
    taxableAmountYen,
    taxableAmountBasis: "unknown",
    taxYen,
    roundingMethod: "unknown",
    confidence: {},
    warnings: [],
    status: "ambiguous",
  });

  const makeCtx = (args: {
    amountYen: number;
    items: StoredDoc[];
    taxSummaries: ReturnType<typeof ambiguousSummary>[];
    status?: string;
  }) =>
    createInMemoryMutationCtx({
      draft: {
        _id: DRAFT_ID,
        groupId: GROUP_ID,
        status: args.status ?? "needs_review",
        documentType: "receipt",
        shopName: "テスト店",
        date: "2026-09-10",
        amountYen: args.amountYen,
        categoryId: CAT_ID,
        confidence: { shopName: 1, date: 1, amountYen: 1, categoryId: 1 },
        warnings: [],
        reviewReasons: ["user_confirmation_required"],
        taxSummaries: args.taxSummaries,
        createdAt: 1,
        updatedAt: 1,
      },
      items: args.items,
    });

  const save = (ctx: MutationCtx, amountYen: number) =>
    updateForReviewHandler(ctx, {
      draftId: DRAFT_ID,
      documentType: "receipt",
      shopName: "テスト店",
      date: "2026-09-10",
      amountYen,
      categoryId: CAT_ID,
    });

  it.each([false, true])(
    "注記を含む外税は印字矛盾を保持し、支払額と一致する税込額を登録する（矛盾=%s）",
    async (conflict) => {
      const { ctx, getDraft, getItems } = makeCtx({
        amountYen: 265,
        taxSummaries: [ambiguousSummary(8, 246, 19, "external")],
        items: [108, 138].map((amount, index) =>
          resolvedItem({
            _id: `item-${index}`,
            itemName: `商品${index}`,
            amountYen: amount,
            printedAmountYen: amount,
            amountBasis: "tax_excluded",
          }),
        ),
      });
      const line = (rawText: string, amountYen: number | null, sourceLineIndex: number) => ({
        rawText,
        amountYen,
        amountText: amountYen === null ? null : String(amountYen),
        sourceLineIndex,
        explicitlyPrinted: true,
        lineRoleCandidates: ["unknown"],
        roleConfidence: 1,
      });
      await ctx.db.patch(DRAFT_ID, {
        rawObservation: {
          source: "ai_ocr",
          observedAt: 1,
          lines: [
            line("8%対象額 246円", 246, 0),
            line(conflict ? "外税8% 20円" : "外税8% 19円", conflict ? 20 : 19, 1),
            line("合計 265円", 265, 2),
            line("※印は軽減税率対象商品です。", null, 3),
          ],
        },
      } as never);
      await save(ctx, 265);
      await save(ctx, 265);
      const register = () =>
        buildDraftRegistrationItems(
          getDraft() as unknown as Doc<"aiExpenseDrafts">,
          getItems() as unknown as Doc<"aiExpenseDraftItems">[],
        );
      expect(getDraft().taxSummaries[0].status).toBe(conflict ? "contradictory" : "verified");
      expect(getItems().map((item) => item.normalizedAmountYen)).toEqual([116, 149]);
      expect(register().reduce((sum, item) => sum + item.amountYen, 0)).toBe(265);
    },
  );

  it("税込・混在税率で未確定が残る下書きを保存で自己修復し登録できる", async () => {
    const { ctx, getDraft, getItems } = makeCtx({
      amountYen: 3500,
      taxSummaries: [
        ambiguousSummary(8, 2000, 148, "included"),
        ambiguousSummary(10, 1500, 136, "included"),
      ],
      items: [
        resolvedItem({
          _id: "item-1",
          itemName: "食料品A",
          amountYen: 1000,
          printedAmountYen: 1000,
        }),
        resolvedItem({
          _id: "item-2",
          itemName: "食料品B",
          amountYen: 1000,
          printedAmountYen: 1000,
        }),
        resolvedItem({
          _id: "item-3",
          itemName: "日用品",
          amountYen: 1500,
          printedAmountYen: 1500,
          taxRatePercent: 10,
        }),
      ],
    });
    const register = () =>
      buildDraftRegistrationItems(
        getDraft() as unknown as Doc<"aiExpenseDrafts">,
        getItems() as unknown as Doc<"aiExpenseDraftItems">[],
      );
    // 再現条件: 明細は解決済み表示だが配分は未確定のまま永続化されている
    expect(getItems().every((i) => i.taxAllocationStatus === "unallocated")).toBe(true);

    await save(ctx, 3500);

    expect(getDraft().status).toBe("registered"); // #1766: 確認理由の無い保存はその場で自動登録される
    for (const item of getItems()) {
      expect(item.taxAllocationStatus).toBe("allocated");
      expect(item.normalizedAmountYen).toBe(item.printedAmountYen);
    }
    expect(register().reduce((sum, i) => sum + i.amountYen, 0)).toBe(3500);
    expect(getDraft().taxSummaries).toMatchObject([
      { taxableAmountBasis: "tax_included", status: "verified" },
      { taxableAmountBasis: "tax_included", status: "verified" },
    ]);
  });

  it("税抜・割引明細を含む下書きを保存で税込登録額まで確定する", async () => {
    const { ctx, getDraft, getItems } = makeCtx({
      amountYen: 2507,
      taxSummaries: [
        ambiguousSummary(8, 916, 73, "external"),
        ambiguousSummary(10, 1380, 138, "external"),
      ],
      items: [
        resolvedItem({
          _id: "item-1",
          itemName: "商品A",
          amountYen: 500,
          printedAmountYen: 500,
          amountBasis: "tax_excluded",
        }),
        resolvedItem({
          _id: "item-2",
          itemName: "商品B",
          amountYen: 500,
          printedAmountYen: 500,
          amountBasis: "tax_excluded",
        }),
        resolvedItem({
          _id: "item-3",
          itemName: "値引",
          amountYen: -84,
          printedAmountYen: -84,
          amountBasis: "tax_excluded",
          lineType: "discount",
        }),
        resolvedItem({
          _id: "item-4",
          itemName: "商品C",
          amountYen: 1380,
          printedAmountYen: 1380,
          amountBasis: "tax_excluded",
          taxRatePercent: 10,
        }),
      ],
    });
    const register = () =>
      buildDraftRegistrationItems(
        getDraft() as unknown as Doc<"aiExpenseDrafts">,
        getItems() as unknown as Doc<"aiExpenseDraftItems">[],
      );
    // 税抜は normalizedAmountYen が未確定なので保存前の登録は拒否される
    expect(register).toThrow(/未確定/);

    await save(ctx, 2507);

    expect(getDraft().status).toBe("registered"); // #1766: 確認理由の無い保存はその場で自動登録される
    expect(getItems().every((i) => i.taxAllocationStatus === "allocated")).toBe(true);
    expect(getItems().reduce((sum, i) => sum + Number(i.normalizedAmountYen), 0)).toBe(2507);
    expect(register().reduce((sum, i) => sum + i.amountYen, 0)).toBe(2507);
  });

  it("明細置換を伴う保存でも税フィールドを引き継いで配分を完了する", async () => {
    const { ctx, getDraft, getItems } = makeCtx({
      amountYen: 3500,
      taxSummaries: [
        ambiguousSummary(8, 2000, 148, "included"),
        ambiguousSummary(10, 1500, 136, "included"),
      ],
      items: [
        resolvedItem({
          _id: "item-1",
          itemName: "食料品A",
          amountYen: 1000,
          printedAmountYen: 1000,
        }),
        resolvedItem({
          _id: "item-2",
          itemName: "食料品B",
          amountYen: 1000,
          printedAmountYen: 1000,
        }),
        resolvedItem({
          _id: "item-3",
          itemName: "日用品",
          amountYen: 1500,
          printedAmountYen: 1500,
          taxRatePercent: 10,
        }),
      ],
    });

    await updateForReviewHandler(ctx, {
      draftId: DRAFT_ID,
      documentType: "receipt",
      shopName: "テスト店",
      date: "2026-09-10",
      amountYen: 3500,
      categoryId: CAT_ID,
      items: getItems().map((i) => ({
        itemId: i._id as Id<"aiExpenseDraftItems">,
        itemName: String(i.itemName),
        amountYen: Number(i.printedAmountYen),
        categoryId: CAT_ID,
      })),
    });

    expect(getDraft().status).toBe("registered"); // #1766: 確認理由の無い保存はその場で自動登録される
    expect(getItems().every((i) => i.taxAllocationStatus === "allocated")).toBe(true);
    expect(
      buildDraftRegistrationItems(
        getDraft() as unknown as Doc<"aiExpenseDrafts">,
        getItems() as unknown as Doc<"aiExpenseDraftItems">[],
      ).reduce((sum, i) => sum + i.amountYen, 0),
    ).toBe(3500);
  });

  it("旧形式の内訳モードが不明でも、確認済みの商品から再計算して登録できる", async () => {
    const { ctx, getDraft, getItems } = makeCtx({
      amountYen: 3500,
      taxSummaries: [
        {
          taxRatePercent: 8,
          taxMode: "unknown",
          taxableAmountYen: 2000,
          taxableAmountBasis: "unknown",
          taxYen: 148,
          roundingMethod: "unknown",
          confidence: {},
          warnings: [],
          status: "ambiguous",
        },
        {
          taxRatePercent: 10,
          taxMode: "unknown",
          taxableAmountYen: 1500,
          taxableAmountBasis: "unknown",
          taxYen: 136,
          roundingMethod: "unknown",
          confidence: {},
          warnings: [],
          status: "ambiguous",
        },
      ],
      items: [
        resolvedItem({
          _id: "item-1",
          itemName: "食料品A",
          amountYen: 1000,
          printedAmountYen: 1000,
        }),
        resolvedItem({
          _id: "item-2",
          itemName: "食料品B",
          amountYen: 1000,
          printedAmountYen: 1000,
        }),
        resolvedItem({
          _id: "item-3",
          itemName: "日用品",
          amountYen: 1500,
          printedAmountYen: 1500,
          taxRatePercent: 10,
        }),
      ],
    });
    const register = () =>
      buildDraftRegistrationItems(
        getDraft() as unknown as Doc<"aiExpenseDrafts">,
        getItems() as unknown as Doc<"aiExpenseDraftItems">[],
      );

    await save(ctx, 3500);

    expect(getDraft().status).toBe("registered"); // #1766: 確認理由の無い保存はその場で自動登録される
    expect(getItems().every((i) => i.taxAllocationStatus === "allocated")).toBe(true);
    expect(register().reduce((sum, item) => sum + item.amountYen, 0)).toBe(3500);
    expect(getDraft().receiptInterpretation).toMatchObject({
      source: "legacy_projection",
      values: {
        taxSummaries: expect.arrayContaining([expect.objectContaining({ taxMode: "unknown" })]),
      },
    });
  });
  it("原文のない同一税率の旧税額を全体確認後の再保存で再入力しない", async () => {
    const { ctx, getDraft, getItems } = makeCtx({
      amountYen: 4810,
      taxSummaries: [ambiguousSummary(10, 4373, 999, "included")],
      items: [
        resolvedItem({
          _id: "item-1",
          itemName: "商品",
          amountYen: 4810,
          printedAmountYen: 4810,
          taxRatePercent: 10,
        }),
      ],
    });
    // #1766: 全体確認の保存で自動登録されると税率上書きは受け付けられないため、
    // 実画面と同じく登録前（needs_review）の間に上書きを済ませる
    for (const taxRatePercent of [8, 10] as const) {
      await updateDraftItemTaxOverridesHandler(
        ctx,
        {
          draftId: DRAFT_ID,
          itemId: "item-1" as Id<"aiExpenseDraftItems">,
          taxRatePercent,
        },
        GROUP_ID,
      );
    }
    await updateForReviewHandler(ctx, {
      draftId: DRAFT_ID,
      documentType: "receipt",
      shopName: "テスト店",
      date: "2026-09-10",
      amountYen: 4810,
      categoryId: CAT_ID,
      priceTaxTreatment: "included",
      taxRateComposition: "rate10",
    });
    expect(getDraft().status).toBe("registered"); // #1766: 確認理由の無い保存はその場で自動登録される
    await save(ctx, 4810);
    expect(getDraft().status).toBe("registered"); // #1766: 確認理由の無い保存はその場で自動登録される
    expect(getDraft().taxSummaries).toMatchObject([
      { taxYen: 437, valueOrigin: { source: "items" } },
    ]);
    expect(
      buildDraftRegistrationItems(
        getDraft() as unknown as Doc<"aiExpenseDrafts">,
        getItems() as unknown as Doc<"aiExpenseDraftItems">[],
      ).reduce((sum, item) => sum + item.amountYen, 0),
    ).toBe(4810);
  });
  it("旧フォームの明示的な対象額訂正は計算結果と分離して履歴へ残す", async () => {
    const { ctx, getDraft } = makeCtx({
      amountYen: 4810,
      taxSummaries: [ambiguousSummary(10, 4373, 437, "included")],
      items: [
        resolvedItem({
          _id: "item-1",
          itemName: "商品",
          amountYen: 4810,
          printedAmountYen: 4810,
          taxRatePercent: 10,
        }),
      ],
    });
    const correction = {
      ...getDraft().taxSummaries[0],
      taxableAmountYen: 4000,
      userEditedFields: ["taxableAmountYen"],
      valueOrigin: { source: "user" },
    };
    await ctx.db.patch(DRAFT_ID, {
      receiptUserOverride: {
        source: "user",
        updatedAt: 1,
        fields: ["taxSummaries"],
        values: {
          status: "needs_review",
          documentType: "receipt",
          confidence: {},
          warnings: [],
          reviewReasons: [],
          items: [],
          taxSummaries: [correction],
        },
      },
    } as never);
    await save(ctx, 4810);
    await save(ctx, 4810);
    expect(getDraft().taxSummaries).toMatchObject([
      { taxableAmountYen: 4810, valueOrigin: { source: "items" } },
    ]);
    expect(getDraft().receiptUserOverride.taxSummaryCorrections).toEqual([correction]);
  });
  it("metadataのない旧税額訂正438円を原文437円へ戻さず再保存できる", async () => {
    const { ctx, getDraft, getItems } = makeCtx({
      amountYen: 4810,
      taxSummaries: [ambiguousSummary(10, 4373, 437, "included")],
      items: [
        resolvedItem({
          _id: "item-1",
          itemName: "商品",
          amountYen: 4810,
          printedAmountYen: 4810,
          taxRatePercent: 10,
        }),
      ],
    });
    const correction = { ...getDraft().taxSummaries[0], taxYen: 438 };
    await ctx.db.patch(DRAFT_ID, {
      rawObservation: {
        source: "ai_ocr",
        observedAt: 1,
        lines: [
          {
            rawText: "内消費税10%437円",
            amountYen: 437,
            amountText: "437",
            explicitlyPrinted: true,
            sourceLineIndex: 0,
            lineRoleCandidates: ["tax"],
            roleConfidence: 1,
          },
        ],
      },
      receiptUserOverride: {
        source: "user",
        updatedAt: 1,
        fields: ["taxSummaries"],
        values: {
          status: "needs_review",
          documentType: "receipt",
          confidence: {},
          warnings: [],
          reviewReasons: [],
          items: [],
          taxSummaries: [correction],
        },
      },
    } as never);
    await save(ctx, 4810);
    await save(ctx, 4810);
    expect(getDraft().taxSummaries).toMatchObject([{ taxYen: 438 }]);
    expect(getDraft().receiptUserOverride.taxSummaryCorrections).toMatchObject([
      { taxYen: 438, userEditedFields: ["taxYen"] },
    ]);
    expect(getDraft().receiptTaxDecision.taxAmount).toMatchObject({
      printedTaxYen: 437,
      userConfirmedTaxYen: 438,
      source: "user",
    });
    expect(getItems().reduce((sum, item) => sum + item.allocatedTaxYen, 0)).toBe(437);
  });

  it("旧下書きの初回保存前の商品・合計・基本情報を復元できる", async () => {
    const { ctx, getDraft, getItems } = makeCtx({
      amountYen: 4810,
      taxSummaries: [ambiguousSummary(10, 4373, 437, "included")],
      items: [
        resolvedItem({
          _id: "item-1",
          itemName: "元の商品",
          amountYen: 4810,
          printedAmountYen: 4810,
          taxRatePercent: 10,
        }),
      ],
    });
    await updateForReviewHandler(ctx, {
      draftId: DRAFT_ID,
      documentType: "receipt",
      shopName: "修正後の店",
      date: "2026-10-12",
      amountYen: 5500,
      categoryId: CAT_ID,
      items: [
        {
          itemId: "item-1" as Id<"aiExpenseDraftItems">,
          itemName: "修正後の商品",
          amountYen: 5500,
          categoryId: CAT_ID,
          confidence: { itemName: 1, amountYen: 1, categoryId: 1 },
        },
      ],
    });
    expect(getDraft().amountYen).toBe(5500);
    expect(getDraft().receiptInterpretation.values).toMatchObject({
      shopName: "テスト店",
      date: "2026-09-10",
      amountYen: 4810,
      items: [{ itemName: "元の商品", amountYen: 4810 }],
    });
    await resetReceiptToAiInterpretationHandler(ctx, { draftId: DRAFT_ID }, GROUP_ID);
    expect(getDraft()).toMatchObject({ shopName: "テスト店", date: "2026-09-10", amountYen: 4810 });
    expect(getItems()).toMatchObject([{ itemName: "元の商品", amountYen: 4810 }]);
  });
});
