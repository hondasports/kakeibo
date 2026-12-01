// @vitest-environment edge-runtime

import { convexTest } from "convex-test";
import { expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexTestModules } from "../test.setup";

it("保存した2週の支出を公開サマリーが日付・金額・カテゴリごとに区別する", async () => {
  const t = convexTest(schema, convexTestModules);
  const userId = "week-summary-user";
  const { currentCategory, previousCategory } = await t.run(async (ctx) => {
    const groupId = await ctx.db.insert("groups", {
      name: "週次サマリーのテスト",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("groupMembers", {
      groupId,
      userId,
      role: "owner",
      createdAt: 1,
      updatedAt: 1,
    });
    const categoryDefaults = {
      groupId,
      isActive: true,
      color: "#AAB7C4",
      createdAt: 1,
      updatedAt: 1,
    };
    return {
      currentCategory: await ctx.db.insert("categories", {
        ...categoryDefaults,
        name: "食費",
        sortOrder: 0,
      }),
      previousCategory: await ctx.db.insert("categories", {
        ...categoryDefaults,
        name: "日用品",
        sortOrder: 1,
      }),
    };
  });
  const member = t.withIdentity({
    tokenIdentifier: userId,
    subject: userId,
    issuer: "https://issuer.example",
  });
  const create = api.expenseEntries.mutations.createExpenseEntries;
  await member.mutation(create, {
    date: "2026-06-14",
    shopName: "前週比較用ストア",
    items: [{ categoryId: previousCategory, amountYen: 7000, title: "前週の商品" }],
  });
  await member.mutation(create, {
    date: "2026-06-15",
    shopName: "今週比較用ストア",
    items: [{ categoryId: currentCategory, amountYen: 6280, title: "今週の商品" }],
  });

  const args = { weekStartDate: "2026-06-15" };
  const week = await member.query(api.receipts.summaries.getWeekSummaryWithCategories, args);
  expect(week).toMatchObject({
    count: 1,
    totalAmountYen: 6280,
    prevWeekReceiptCount: 1,
    prevWeekTotalAmountYen: 7000,
    byCategory: [{ categoryId: currentCategory, categoryName: "食費", totalAmountYen: 6280 }],
    receipts: [{ date: "2026-06-15", categoryId: currentCategory, amountYen: 6280 }],
  });
  const fourWeeks = await member.query(api.receipts.summaries.getFourWeeksSummary, args);
  expect(fourWeeks.weeks).toHaveLength(4);
  expect(fourWeeks.weeks.slice(-2)).toMatchObject([
    {
      weekStartDate: "2026-06-08",
      totalAmountYen: 7000,
      byCategory: [{ categoryId: previousCategory, totalAmountYen: 7000 }],
    },
    {
      weekStartDate: "2026-06-15",
      totalAmountYen: 6280,
      byCategory: [{ categoryId: currentCategory, totalAmountYen: 6280 }],
    },
  ]);
});
