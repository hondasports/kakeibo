import {
  AI_EXPENSE_DRAFT_CONFIDENCE_THRESHOLD,
  type AiExpenseDraftDocumentType,
} from "./constants";
import type { ReceiptItemLineType } from "../receipt/discountItems";
import { analyzeRegistrationAmounts } from "./draftAmountTaxJudgment";
import { resolveReceiptShopNameFromDraft } from "./shopName";

type ItemConfidence = {
  itemName?: number;
  amountYen?: number;
  categoryName?: number;
  categoryId?: number;
};

type ReviewItemLike = {
  amountYen: number;
  normalizedAmountYen?: number;
  categoryId?: string;
  confidence: ItemConfidence;
};

export function hasLowConfidenceItem(item: { confidence?: ItemConfidence | undefined }): boolean {
  const confidence = item.confidence ?? {};
  return (
    (confidence.itemName ?? 1) < AI_EXPENSE_DRAFT_CONFIDENCE_THRESHOLD ||
    (confidence.amountYen ?? 1) < AI_EXPENSE_DRAFT_CONFIDENCE_THRESHOLD ||
    (confidence.categoryId ?? confidence.categoryName ?? 1) < AI_EXPENSE_DRAFT_CONFIDENCE_THRESHOLD
  );
}

export type ItemSummary = {
  itemTotalYen: number;
  /** 下書き金額が無い等で差分を出せない場合は省略（Convex では undefined はキー非存在として保存される）。 */
  itemDifferenceYen?: number;
  hasUncategorizedItems: boolean;
  hasLowConfidenceItems: boolean;
  categoryAggregates: Array<{ categoryId: string; amountYen: number }>;
};

export function summarizeItems(
  draft: { amountYen?: number },
  items: ReviewItemLike[],
): ItemSummary | undefined {
  if (items.length === 0) {
    return undefined;
  }

  const categoryAmounts = new Map<string, number>();
  let itemTotalYen = 0;
  let hasUncategorizedItems = false;
  let hasLowConfidenceItems = false;

  for (const item of items) {
    const registrationAmountYen = item.normalizedAmountYen ?? item.amountYen;
    itemTotalYen += registrationAmountYen;
    if (item.categoryId === undefined) {
      hasUncategorizedItems = true;
    } else {
      categoryAmounts.set(
        item.categoryId,
        (categoryAmounts.get(item.categoryId) ?? 0) + registrationAmountYen,
      );
    }
    if (hasLowConfidenceItem(item)) {
      hasLowConfidenceItems = true;
    }
  }

  return {
    itemTotalYen,
    itemDifferenceYen: draft.amountYen === undefined ? undefined : draft.amountYen - itemTotalYen,
    hasUncategorizedItems,
    hasLowConfidenceItems,
    categoryAggregates: Array.from(categoryAmounts.entries()).map(([categoryId, amountYen]) => ({
      categoryId,
      amountYen,
    })),
  };
}

export function validatePositiveCategoryTotals(
  items: Array<{ categoryId: string; amountYen: number }>,
): boolean {
  return !analyzeRegistrationAmounts(
    undefined,
    items.map((item) => ({ ...item, itemName: "" })),
  ).nonPositiveCategoryTotal;
}

type DraftForAggregation = {
  amountYen: number;
  categoryId: string;
  documentType?: AiExpenseDraftDocumentType;
  shopName?: string;
  paymentPlace?: string;
  payeeName?: string;
  paymentPurpose?: string;
};

type DraftItemForAggregation = {
  itemName: string;
  lineType?: ReceiptItemLineType;
  amountYen: number;
  normalizedAmountYen?: number;
  categoryId?: string;
  confidence: ItemConfidence;
};

type DraftItemAggregationError =
  | "invalid_item_amount"
  | "missing_category"
  | "low_confidence"
  | "amount_mismatch"
  | "non_positive_category_total";

/** 明細1件の集計可否エラーを判定する。 */
function validateItemForAggregation(
  item: DraftItemForAggregation,
  isInvalidAmount: boolean,
): DraftItemAggregationError | null {
  if (isInvalidAmount) return "invalid_item_amount";
  if (item.categoryId === undefined) return "missing_category";
  if (hasLowConfidenceItem(item)) return "low_confidence";
  return null;
}

/** 明細を検証しながらカテゴリごとの金額を集計する。 */
function accumulateCategoryAmounts(
  items: DraftItemForAggregation[],
  arithmetic: ReturnType<typeof analyzeRegistrationAmounts>,
): { categoryAmounts: Map<string, number> } | { error: DraftItemAggregationError } {
  const categoryAmounts = new Map<string, number>();
  for (const [index, item] of items.entries()) {
    const error = validateItemForAggregation(item, arithmetic.invalidItems[index] ?? false);
    if (error) return { error };
    const registrationAmountYen = item.normalizedAmountYen ?? item.amountYen;
    categoryAmounts.set(
      item.categoryId as string,
      (categoryAmounts.get(item.categoryId as string) ?? 0) + registrationAmountYen,
    );
  }
  return { categoryAmounts };
}

/** カテゴリごとの明細名を収集する。 */
function collectItemNamesByCategory(items: DraftItemForAggregation[]) {
  const itemNamesByCategory = new Map<string, string[]>();
  for (const item of items) {
    if (item.categoryId === undefined) {
      continue;
    }
    const itemNames = itemNamesByCategory.get(item.categoryId) ?? [];
    itemNames.push(item.itemName.trim());
    itemNamesByCategory.set(item.categoryId, itemNames);
  }
  return itemNamesByCategory;
}

/** カテゴリ集計から登録用の明細一覧を組み立てる。 */
function buildAggregatedItems(
  categoryAmounts: Map<string, number>,
  itemNamesByCategory: Map<string, string[]>,
  draft: DraftForAggregation,
) {
  return Array.from(categoryAmounts.entries()).map(([categoryId, amountYen]) => ({
    itemName:
      itemNamesByCategory.get(categoryId)?.join("、") ?? resolveReceiptShopNameFromDraft(draft),
    amountYen,
    categoryId,
  }));
}

export function aggregateDraftItemsByCategory(
  draft: DraftForAggregation,
  items: DraftItemForAggregation[],
):
  | { success: true; items: Array<{ itemName: string; amountYen: number; categoryId: string }> }
  | { success: false; error: DraftItemAggregationError } {
  if (items.length === 0) {
    return {
      success: true,
      items: [
        {
          itemName: resolveReceiptShopNameFromDraft(draft),
          amountYen: draft.amountYen,
          categoryId: draft.categoryId,
        },
      ],
    };
  }

  const arithmetic = analyzeRegistrationAmounts(draft.amountYen, items);
  const accumulated = accumulateCategoryAmounts(items, arithmetic);
  if ("error" in accumulated) return { success: false, error: accumulated.error };

  if (arithmetic.amountMismatch) return { success: false, error: "amount_mismatch" };
  if (arithmetic.nonPositiveCategoryTotal)
    return { success: false, error: "non_positive_category_total" };

  const itemNamesByCategory = collectItemNamesByCategory(items);
  return {
    success: true,
    items: buildAggregatedItems(accumulated.categoryAmounts, itemNamesByCategory, draft),
  };
}

const draftItemAggregationErrorMessages: Record<DraftItemAggregationError, string> = {
  invalid_item_amount: "Draft item amount is required to register",
  missing_category: "Draft item category is required to register",
  low_confidence: "Low confidence draft items must be reviewed before register",
  amount_mismatch: "Draft item total must match draft amount",
  non_positive_category_total: "Draft category total must be greater than zero",
};

/** 明細集計エラーをユーザー向けメッセージに変換する */
export function getDraftItemAggregationErrorMessage(error: DraftItemAggregationError): string {
  return draftItemAggregationErrorMessages[error];
}
