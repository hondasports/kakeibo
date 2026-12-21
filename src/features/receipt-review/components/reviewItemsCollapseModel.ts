import type { ReviewGuidanceItem } from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";
import type { ReviewItemValues } from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";

export function getReviewItemsCollapseState({
  items,
  guidance,
  categoryNames,
  amountMatched,
}: {
  items: Array<Pick<ReviewItemValues, "id" | "categoryId">>;
  guidance: ReviewGuidanceItem[];
  categoryNames: Map<string, string>;
  amountMatched: boolean;
}): { collapsible: false } | { collapsible: true; categoryName: string } {
  if (!amountMatched || items.length === 0) return { collapsible: false };
  const categoryIds = new Set(items.map((item) => item.categoryId));
  if (categoryIds.size !== 1) return { collapsible: false };
  const [categoryId] = categoryIds;
  const categoryName = categoryId ? categoryNames.get(categoryId) : undefined;
  if (!categoryName) return { collapsible: false };
  const itemIds = new Set(items.map((item) => item.id));
  const hasItemGuidance = guidance.some(
    (issue) => itemIds.has(issue.target) || (issue.target === "items" && issue.scope !== "receipt"),
  );
  if (hasItemGuidance) return { collapsible: false };
  return { collapsible: true, categoryName };
}
