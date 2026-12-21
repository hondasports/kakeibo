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

type TestT = ReturnType<typeof convexTest>;

async function seedLatestRecordGroups(t: TestT, userId: string) {
  return await t.run(async (ctx) => {
    const groupId = await ctx.db.insert("groups", {
      name: "最新記録のテスト",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    const otherGroupId = await ctx.db.insert("groups", {
      name: "別グループ",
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
    const categoryId = await ctx.db.insert("categories", {
      groupId,
      name: "食費",
      color: "#AAB7C4",
      sortOrder: 0,
      isActive: true,
      createdAt: 1,
      updatedAt: 1,
    });
    const otherCategoryId = await ctx.db.insert("categories", {
      groupId: otherGroupId,
      name: "食費",
      color: "#AAB7C4",
      sortOrder: 0,
      isActive: true,
      createdAt: 1,
      updatedAt: 1,
    });
    return { categoryId, groupId, otherCategoryId, otherGroupId };
  });
}

function latestRecordMember(t: TestT, userId: string) {
  return t.withIdentity({
    tokenIdentifier: userId,
    subject: userId,
    issuer: "https://issuer.example",
  });
}

it("最後に記録した日は収入のexpenseEntriesも記録として返し、別グループの日付を混ぜない", async () => {
  const t = convexTest(schema, convexTestModules);
  const userId = "latest-record-user";
  const { categoryId, groupId, otherCategoryId, otherGroupId } = await seedLatestRecordGroups(
    t,
    userId,
  );
  await t.run(async (ctx) => {
    await ctx.db.insert("expenseEntries", {
      groupId,
      categoryId,
      date: "2026-05-20",
      amount: 1200,
      title: "支出",
      entryType: "expense",
      source: "manual",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("expenseEntries", {
      groupId,
      date: "2026-06-01",
      amount: 5000,
      title: "収入",
      entryType: "income",
      source: "manual",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("expenseEntries", {
      groupId: otherGroupId,
      categoryId: otherCategoryId,
      date: "2026-06-10",
      amount: 9999,
      title: "別グループの支出",
      entryType: "expense",
      source: "manual",
      createdAt: 1,
      updatedAt: 1,
    });
  });

  const latest = await latestRecordMember(t, userId).query(
    api.receipts.summaries.getLatestRecordDate,
    {},
  );

  expect(latest).toBe("2026-06-01");
});

it("最後に記録した日は互換のreceiptsが新しいときその日付を返す", async () => {
  const t = convexTest(schema, convexTestModules);
  const userId = "latest-legacy-record-user";
  const { categoryId, groupId } = await seedLatestRecordGroups(t, userId);
  await t.run(async (ctx) => {
    await ctx.db.insert("expenseEntries", {
      groupId,
      categoryId,
      date: "2026-05-01",
      amount: 1200,
      title: "支出",
      entryType: "expense",
      source: "manual",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("receipts", {
      groupId,
      categoryId,
      date: "2026-05-20",
      type: "expense",
      shopName: "旧形式の店",
      amountYen: 800,
      weekStartDate: "2026-05-18",
      createdAt: 1,
      updatedAt: 1,
    });
  });

  const latest = await latestRecordMember(t, userId).query(
    api.receipts.summaries.getLatestRecordDate,
    {},
  );

  expect(latest).toBe("2026-05-20");
});

it("最後に記録した日は記録がなければnullを返す", async () => {
  const t = convexTest(schema, convexTestModules);
  const userId = "latest-empty-record-user";
  await seedLatestRecordGroups(t, userId);

  const latest = await latestRecordMember(t, userId).query(
    api.receipts.summaries.getLatestRecordDate,
    {},
  );

  expect(latest).toBeNull();
});

it("最後に記録した日はグループ未所属では拒否する", async () => {
  const t = convexTest(schema, convexTestModules);
  const userId = "latest-record-member-user";
  const { groupId } = await seedLatestRecordGroups(t, userId);
  expect(groupId).toBeDefined();
  const outsider = latestRecordMember(t, "latest-record-outsider");

  await expect(outsider.query(api.receipts.summaries.getLatestRecordDate, {})).rejects.toThrow(
    "グループに所属していません",
  );
});
