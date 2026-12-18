// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import type { FunctionArgs } from "convex/server";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexTestModules } from "../test.setup";

const identity = {
  tokenIdentifier: "new-item-tax-user",
  subject: "new-item-tax-user",
  issuer: "https://issuer.example",
};

const confidence = { documentType: 1, shopName: 1, date: 1, amountYen: 1, categoryId: 1 };

const external10Summary = {
  taxRatePercent: 10 as const,
  taxMode: "external" as const,
  taxableAmountYen: 100,
  taxableAmountBasis: "tax_excluded" as const,
  taxYen: 10,
  roundingMethod: "round" as const,
  status: "verified" as const,
  confidence: {},
  warnings: [],
};

async function setup({ includeTaxSummary = true }: { includeTaxSummary?: boolean } = {}) {
  const t = convexTest(schema, convexTestModules);
  const ids = await t.run(async ({ db }) => {
    const groupId = await db.insert("groups", {
      name: "group",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    await db.insert("users", {
      userId: identity.tokenIdentifier,
      displayName: "user",
      activeGroupId: groupId,
      createdAt: 1,
      updatedAt: 1,
    });
    await db.insert("groupMembers", {
      groupId,
      userId: identity.tokenIdentifier,
      role: "owner",
      createdAt: 1,
      updatedAt: 1,
    });
    const categoryId = await db.insert("categories", {
      groupId,
      name: "food",
      color: "#000000",
      isActive: true,
      sortOrder: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    const draftId = await db.insert("aiExpenseDrafts", {
      groupId,
      sourceType: "image_upload",
      status: "needs_review",
      documentType: "receipt",
      shopName: "店",
      date: "2026-12-01",
      amountYen: 110,
      categoryId,
      confidence,
      warnings: [],
      reviewReasons: ["user_confirmation_required"],
      ...(includeTaxSummary ? { taxSummaries: [external10Summary] } : {}),
      createdAt: 1,
      updatedAt: 1,
    });
    return { groupId, categoryId, draftId };
  });
  const save = (
    items: NonNullable<FunctionArgs<typeof api.aiExpenseDrafts.mutations.updateForReview>["items"]>,
  ) =>
    t.withIdentity(identity).mutation(api.aiExpenseDrafts.mutations.updateForReview, {
      draftId: ids.draftId,
      documentType: "receipt",
      shopName: "店",
      date: "2026-12-01",
      amountYen: 110,
      categoryId: ids.categoryId,
      items,
    });
  return { t, ids, save };
}

describe("追加明細の税設定保存", () => {
  it("itemIdの無い明細にconfirmedTaxRatePercentとconfirmedAmountBasisを送ると保存される", async () => {
    const { t, ids, save } = await setup();

    await save([
      {
        itemName: "追加商品",
        amountYen: 100,
        categoryId: ids.categoryId,
        confirmedTaxRatePercent: 10,
        confirmedAmountBasis: "tax_excluded",
      },
    ]);

    const rows = await t.run(({ db }) =>
      db
        .query("aiExpenseDraftItems")
        .withIndex("by_draft_id", (q) => q.eq("draftId", ids.draftId))
        .collect(),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      itemName: "追加商品",
      amountBasis: "tax_excluded",
      taxRatePercent: 10,
    });
    expect(rows[0].taxConfirmedFields).toHaveLength(2);
    expect(rows[0].taxConfirmedFields).toEqual(
      expect.arrayContaining(["amountBasis", "taxRatePercent"]),
    );
  });

  it("itemIdありで確認値を送らない既存明細は従来どおり税情報を引き継ぐ", async () => {
    const { t, ids, save } = await setup();
    const itemId = await t.run(({ db }) =>
      db.insert("aiExpenseDraftItems", {
        groupId: ids.groupId,
        draftId: ids.draftId,
        itemName: "既存商品",
        amountYen: 100,
        printedAmountYen: 100,
        normalizedAmountYen: 110,
        allocatedTaxYen: 10,
        amountBasis: "tax_excluded",
        taxRatePercent: 10,
        taxAllocationStatus: "allocated",
        taxResolutionStatus: "resolved",
        taxResolutionSource: "item_explicit",
        taxConfirmedFields: ["amountBasis", "taxRatePercent"],
        categoryId: ids.categoryId,
        confidence: {},
        createdAt: 1,
        updatedAt: 1,
      }),
    );

    await save([
      {
        itemId,
        itemName: "既存商品",
        amountYen: 100,
        categoryId: ids.categoryId,
      },
    ]);

    expect(await t.run(({ db }) => db.get(itemId))).toMatchObject({
      amountBasis: "tax_excluded",
      taxRatePercent: 10,
      taxConfirmedFields: ["amountBasis", "taxRatePercent"],
    });
  });

  it("既存の税メタデータが無い下書きでも、追加明細に確認した税設定を登録額計算へ反映する", async () => {
    const { t, ids, save } = await setup({ includeTaxSummary: false });

    await save([
      {
        itemName: "追加商品",
        amountYen: 100,
        categoryId: ids.categoryId,
        confirmedTaxRatePercent: 10,
        confirmedAmountBasis: "tax_excluded",
      },
    ]);

    const rows = await t.run(({ db }) =>
      db
        .query("aiExpenseDraftItems")
        .withIndex("by_draft_id", (q) => q.eq("draftId", ids.draftId))
        .collect(),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      itemName: "追加商品",
      printedAmountYen: 100,
      amountYen: 110,
      normalizedAmountYen: 110,
      allocatedTaxYen: 10,
      amountBasis: "tax_excluded",
      taxRatePercent: 10,
      taxAllocationStatus: "allocated",
      taxResolutionStatus: "resolved",
      taxResolutionSource: "item_explicit",
    });
    expect(rows[0].taxConfirmedFields).toEqual(
      expect.arrayContaining(["amountBasis", "taxRatePercent"]),
    );
    expect(await t.run(({ db }) => db.get(ids.draftId))).toMatchObject({
      status: "ready",
      reviewReasons: [],
    });
  });

  it("税メタデータもスナップショットも無い下書きでは、確認値付き追加による再解釈後も置換前の明細へ戻せる", async () => {
    const { t, ids, save } = await setup({ includeTaxSummary: false });
    await t.run(({ db }) =>
      db.insert("aiExpenseDraftItems", {
        groupId: ids.groupId,
        draftId: ids.draftId,
        itemName: "元の商品",
        amountYen: 110,
        printedAmountYen: 110,
        categoryId: ids.categoryId,
        confidence: {},
        createdAt: 1,
        updatedAt: 1,
      }),
    );

    await save([
      {
        itemName: "追加商品",
        amountYen: 100,
        categoryId: ids.categoryId,
        confirmedTaxRatePercent: 10,
        confirmedAmountBasis: "tax_excluded",
      },
    ]);
    expect(
      await t.run(({ db }) =>
        db
          .query("aiExpenseDraftItems")
          .withIndex("by_draft_id", (q) => q.eq("draftId", ids.draftId))
          .collect(),
      ),
    ).toHaveLength(1);

    await t
      .withIdentity(identity)
      .mutation(api.aiExpenseDrafts.mutations.resetReceiptToAiInterpretation, {
        draftId: ids.draftId,
      });

    const restored = await t.run(({ db }) =>
      db
        .query("aiExpenseDraftItems")
        .withIndex("by_draft_id", (q) => q.eq("draftId", ids.draftId))
        .collect(),
    );
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({
      itemName: "元の商品",
      amountYen: 110,
      printedAmountYen: 110,
      categoryId: ids.categoryId,
    });
  });

  it("税メタデータが無く確認値も無い追加明細では、従来どおり税再解釈しない", async () => {
    const { t, ids, save } = await setup({ includeTaxSummary: false });

    await save([
      {
        itemName: "追加商品",
        amountYen: 100,
        categoryId: ids.categoryId,
      },
    ]);

    const rows = await t.run(({ db }) =>
      db
        .query("aiExpenseDraftItems")
        .withIndex("by_draft_id", (q) => q.eq("draftId", ids.draftId))
        .collect(),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toHaveProperty("amountBasis");
    expect(rows[0]).not.toHaveProperty("taxRatePercent");
    expect(rows[0]).not.toHaveProperty("allocatedTaxYen");
    expect(rows[0]).not.toHaveProperty("taxResolutionStatus");
    const draft = await t.run(({ db }) => db.get(ids.draftId));
    expect(draft?.receiptTaxDecision).toBeUndefined();
    expect(draft?.taxSummaries).toBeUndefined();
  });
});
