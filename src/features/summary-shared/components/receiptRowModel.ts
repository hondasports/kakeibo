import { formatDateForDisplay } from "../../week";
import { formatDateWithYearForDisplay } from "../../../utils/date";
import type { ReceiptDateFormat, ReceiptItem } from "../types/types";
import type { CategoryPreview } from "./ReceiptRow";

/** 一覧行の表示名・日付・aria label・カテゴリ表示を導出する。 */
export function resolveReceiptRowView({
  receipt,
  dateFormat = "monthDay",
  isDetail = false,
  combinedShopName,
  selected = false,
  previewCategory = null,
}: {
  receipt: ReceiptItem;
  dateFormat?: ReceiptDateFormat;
  isDetail?: boolean;
  combinedShopName?: string;
  selected?: boolean;
  previewCategory?: CategoryPreview | null;
}) {
  const displayName =
    receipt.type === "income" ? (receipt.bankName ?? "不明") : (receipt.shopName ?? "不明");
  const formatDate =
    dateFormat === "yearMonthDay" ? formatDateWithYearForDisplay : formatDateForDisplay;
  const actionLabelSuffix = `${combinedShopName ?? displayName}（${formatDate(receipt.date)}）`;
  const showItemName =
    isDetail ||
    (combinedShopName !== undefined && receipt.itemName?.trim() !== combinedShopName.trim());
  const categoryName = selected && previewCategory ? previewCategory.name : receipt.categoryName;
  const categoryColor =
    selected && previewCategory?.color ? previewCategory.color : receipt.categoryColor;
  return {
    displayName,
    formatDate,
    actionLabelSuffix,
    showItemName,
    categoryName,
    categoryColor,
  };
}
