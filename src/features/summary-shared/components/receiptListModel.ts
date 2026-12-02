import type { ReceiptGroup, ReceiptItem } from "../types/types";
import { groupReceiptItems } from "../types/types";
import { getVisibleSelectableReceipts } from "../utils/bulkSelection";

/** レシート明細をグループ化し、表示順を決める。 */
export function buildOrderedReceiptGroups(receipts: ReceiptItem[], preserveOrder?: boolean) {
  const receiptGroups = groupReceiptItems(receipts);
  return preserveOrder
    ? receiptGroups
    : receiptGroups
        .map((group, index) => ({ group, index }))
        .sort((a, b) => b.group.date.localeCompare(a.group.date) || b.index - a.index)
        .map(({ group }) => group);
}

/** 展開状態に応じて表示するレシートグループを返す。 */
export function resolveVisibleReceiptGroups(
  orderedReceiptGroups: ReceiptGroup[],
  expanded: boolean,
  maxVisibleGroups: number,
) {
  return expanded || maxVisibleGroups === Number.POSITIVE_INFINITY
    ? orderedReceiptGroups
    : orderedReceiptGroups.slice(0, maxVisibleGroups);
}

/** 表示中グループにある選択可能な明細を集める。 */
export function collectVisibleSelectableItems(visibleReceiptGroups: ReceiptGroup[]) {
  return visibleReceiptGroups.flatMap((group) => getVisibleSelectableReceipts(group.items));
}

/** 表示中明細の全選択・一部選択状態を求める。 */
export function resolveVisibleSelectionState(
  visibleItems: ReceiptItem[],
  isSelected?: (receipt: ReceiptItem) => boolean,
) {
  const visibleSelectedCount = visibleItems.filter((item) => isSelected?.(item)).length;
  return {
    visibleSelectedCount,
    allVisibleSelected: visibleItems.length > 0 && visibleSelectedCount === visibleItems.length,
    someVisibleSelected: visibleSelectedCount > 0 && visibleSelectedCount !== visibleItems.length,
  };
}
