import { z } from "zod";
import type { ReceiptReviewDraft, ReceiptReviewItem } from "./index";

export const MAX_LAB_IMAGE_DATA_URL_LENGTH = 7_000_000;
const ALLOWED_IMAGE_DATA_URL_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=\s]+$/;

export function isValidReceiptImageDataUrl(value: string): boolean {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_LAB_IMAGE_DATA_URL_LENGTH
  ) {
    return false;
  }
  return ALLOWED_IMAGE_DATA_URL_PATTERN.test(value);
}

const VALID_CATEGORY_IDS = new Set(["food", "household", "transport", "other"]);

export const extractedReceiptSchema = z.object({
  documentType: z.enum(["receipt", "convenience_payment", "unknown"]).default("receipt"),
  shopName: z.string().max(120).nullable().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  amountYen: z.number().int().min(0).max(10_000_000).nullable().optional(),
  categoryId: z.enum(["food", "household", "transport", "other"]).nullable().optional(),
  warnings: z.array(z.string().max(200)).max(10).default([]),
  items: z
    .array(
      z.object({
        itemName: z.string().min(1).max(120),
        amountYen: z.number().int().min(-10_000_000).max(10_000_000),
        categoryId: z.enum(["food", "household", "transport", "other"]).nullable().optional(),
        memo: z.string().max(200).nullable().optional(),
        lineType: z
          .enum(["item", "discount", "promotion_adjustment", "unknown"])
          .nullable()
          .optional(),
        taxRatePercent: z
          .union([z.literal(0), z.literal(8), z.literal(10)])
          .nullable()
          .optional(),
        amountBasis: z.enum(["tax_included", "tax_excluded", "unknown"]).nullable().optional(),
      }),
    )
    .max(50)
    .default([]),
});

export type ExtractedReceiptPayload = z.infer<typeof extractedReceiptSchema>;

/** Converts structured Vision extraction output into a validated Lab ReceiptReviewDraft. */
export function buildDraftFromExtractedReceipt(
  extracted: ExtractedReceiptPayload,
): ReceiptReviewDraft {
  const items: ReceiptReviewItem[] = extracted.items.map((item, index) => ({
    id: `img-item-${index + 1}`,
    itemName: item.itemName.trim() || `明細 ${index + 1}`,
    amountYen: Math.trunc(item.amountYen),
    ...(item.categoryId && VALID_CATEGORY_IDS.has(item.categoryId)
      ? { categoryId: item.categoryId }
      : {}),
    ...(item.memo?.trim() ? { memo: item.memo.trim() } : {}),
    lineType: item.lineType ?? (item.amountYen < 0 ? "discount" : "item"),
    ...(item.taxRatePercent !== undefined ? { taxRatePercent: item.taxRatePercent } : {}),
    ...(item.amountBasis ? { amountBasis: item.amountBasis } : {}),
  }));

  const shopName = extracted.shopName?.trim() || undefined;
  const date = extracted.date ?? undefined;
  const amountYen =
    typeof extracted.amountYen === "number" && Number.isInteger(extracted.amountYen)
      ? extracted.amountYen
      : undefined;
  const categoryId =
    extracted.categoryId && VALID_CATEGORY_IDS.has(extracted.categoryId)
      ? extracted.categoryId
      : items.length === 1 && items[0].categoryId
        ? items[0].categoryId
        : undefined;

  return {
    revision: 0,
    documentType: extracted.documentType,
    ...(shopName ? { shopName } : {}),
    ...(date ? { date } : {}),
    ...(amountYen !== undefined ? { amountYen } : {}),
    ...(categoryId ? { categoryId } : {}),
    registrationMode: items.length > 0 ? "detailed" : "totalOnly",
    confidence: {
      documentType: extracted.documentType === "unknown" ? 0.3 : 0.9,
      shopName: shopName ? 0.9 : 0.2,
      date: date ? 0.9 : 0.2,
      amountYen: amountYen !== undefined ? 0.9 : 0.2,
      categoryId: categoryId ? 0.85 : 0.2,
    },
    warnings: extracted.warnings.filter((entry) => entry.trim().length > 0),
    reviewReasons: [],
    items,
  };
}
