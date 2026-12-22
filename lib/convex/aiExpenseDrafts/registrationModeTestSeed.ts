import type { convexTest } from "convex-test";

export const registrationModeUserId = "registration-mode-user";
const userId = registrationModeUserId;

export const registrationModeIdentity = {
  tokenIdentifier: userId,
  subject: `clerk-${userId}`,
  issuer: "https://issuer.example",
};

export async function seedRegisteredDraftWithExpenseEntries(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => {
    const groupId = await ctx.db.insert("groups", {
      name: "家計簿",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("users", {
      userId,
      displayName: "テストユーザー",
      activeGroupId: groupId,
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
    const foodId = await ctx.db.insert("categories", {
      groupId,
      name: "食費",
      color: "#f97316",
      isActive: true,
      sortOrder: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    const dailyId = await ctx.db.insert("categories", {
      groupId,
      name: "日用品",
      color: "#0ea5e9",
      isActive: true,
      sortOrder: 1,
      createdAt: 1,
      updatedAt: 1,
    });
    const draftId = await ctx.db.insert("aiExpenseDrafts", {
      groupId,
      createdByUserId: userId,
      sourceType: "image_upload",
      status: "registered",
      documentType: "receipt",
      shopName: "スーパー青葉",
      date: "2026-08-26",
      amountYen: 1200,
      categoryId: foodId,
      registrationMode: "detailed",
      confidence: { documentType: 1, amountYen: 1, categoryId: 1 },
      reviewReasons: [],
      derivedRegistration: {
        source: "derived",
        destination: "expense_entries",
        registrationMode: "detailed",
        amountYen: 1200,
        date: "2026-08-26",
        categoryIds: [foodId, dailyId],
        registeredAt: 1,
      },
      createdAt: 1,
      updatedAt: 1,
    });
    const foodItemId = await ctx.db.insert("aiExpenseDraftItems", {
      groupId,
      draftId,
      itemName: "食品",
      amountYen: 400,
      categoryId: foodId,
      confidence: { itemName: 1, amountYen: 1, categoryId: 1 },
      createdAt: 1,
      updatedAt: 1,
    });
    const dailyItemId = await ctx.db.insert("aiExpenseDraftItems", {
      groupId,
      draftId,
      itemName: "日用品",
      amountYen: 800,
      categoryId: dailyId,
      confidence: { itemName: 1, amountYen: 1, categoryId: 1 },
      createdAt: 1,
      updatedAt: 1,
    });
    for (const [amount, categoryId, title] of [
      [400, foodId, "食品"],
      [800, dailyId, "日用品"],
    ] as const) {
      await ctx.db.insert("expenseEntries", {
        groupId,
        createdByUserId: userId,
        aiExpenseDraftId: draftId,
        date: "2026-08-26",
        amount,
        categoryId,
        title,
        entryType: "expense",
        source: "ai_suggested",
        createdAt: 1,
        updatedAt: 1,
      });
    }
    return { groupId, foodId, dailyId, draftId, foodItemId, dailyItemId };
  });
}
