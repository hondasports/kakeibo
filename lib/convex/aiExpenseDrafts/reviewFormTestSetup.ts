import { convexTest } from "convex-test";
import type { FunctionArgs } from "convex/server";
import { api } from "../../../convex/_generated/api";
import schema from "../../../convex/schema";
import { convexTestModules } from "../../../convex/test.setup";

export const reviewFormTestIdentity = {
  tokenIdentifier: "target-user",
  subject: "target-user",
  issuer: "https://issuer.example",
};
const identity = reviewFormTestIdentity;

export async function setupReviewFormTest() {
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
    const draft = {
      groupId,
      createdByUserId: identity.tokenIdentifier,
      sourceType: "image_upload" as const,
      status: "needs_review" as const,
      documentType: "receipt" as const,
      shopName: "store",
      date: "2026-11-01",
      amountYen: 198,
      categoryId,
      confidence: {},
      reviewReasons: [],
      createdAt: 1,
      updatedAt: 1,
    };
    const draftId = await db.insert("aiExpenseDrafts", draft);
    const otherDraftId = await db.insert("aiExpenseDrafts", draft);
    const item = {
      groupId,
      draftId,
      itemName: "商品",
      amountYen: 100,
      categoryId,
      confidence: {},
      createdAt: 1,
      updatedAt: 1,
    };
    const productId = await db.insert("aiExpenseDraftItems", item);
    const discountId = await db.insert("aiExpenseDraftItems", {
      ...item,
      itemName: "クーポン",
      lineType: "promotion_adjustment",
      amountYen: -10,
    });
    const otherId = await db.insert("aiExpenseDraftItems", { ...item, draftId: otherDraftId });
    const otherGroupId = await db.insert("groups", {
      name: "other",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    const otherGroupDraftId = await db.insert("aiExpenseDrafts", {
      ...draft,
      groupId: otherGroupId,
    });
    const otherGroupItemId = await db.insert("aiExpenseDraftItems", {
      ...item,
      groupId: otherGroupId,
      draftId: otherGroupDraftId,
    });
    return { groupId, categoryId, draftId, productId, discountId, otherId, otherGroupItemId };
  });
  const save = (
    items: NonNullable<FunctionArgs<typeof api.aiExpenseDrafts.mutations.updateForReview>["items"]>,
  ) =>
    t.withIdentity(identity).mutation(api.aiExpenseDrafts.mutations.updateForReview, {
      draftId: ids.draftId,
      documentType: "receipt",
      shopName: "store",
      date: "2026-11-01",
      amountYen: 198,
      categoryId: ids.categoryId,
      items,
    });
  const product = {
    itemId: ids.productId,
    itemName: "商品",
    amountYen: 100,
    categoryId: ids.categoryId,
  };
  const discount = {
    itemId: ids.discountId,
    itemName: "クーポン",
    lineType: "promotion_adjustment" as const,
    amountYen: -10,
    categoryId: ids.categoryId,
  };
  const added = { itemName: "商品C", amountYen: 108, categoryId: ids.categoryId };
  return { t, ids, save, product, discount, added };
}
