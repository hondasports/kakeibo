import { Box } from "@mui/material";
import { useId, useState } from "react";
import type {
  AiExpenseDraft,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import type { AiExpenseQueueCategory } from "../../../types/aiExpenseQueue";
import type { ReviewGuidanceItem } from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";
import type { AmountBasis } from "../../../../lib/domain/receipt/tax/types";
import { getReviewItemsCollapseState } from "./reviewItemsCollapseModel";
import {
  ReviewItemsCollapseControl,
  ReviewItemsColumnHeader,
  ReviewItemsEmptyState,
  ReviewItemsGuidanceAlerts,
  ReviewItemsRows,
  ReviewItemsSectionHeader,
  ReviewItemsTotalOnlyNotice,
} from "./ReviewDialogItemsSectionParts";

function useReviewItemsListCollapsed({
  collapsible,
  resetKey,
}: {
  collapsible: boolean;
  resetKey: string;
}) {
  const [state, setState] = useState({ resetKey, collapsed: collapsible });
  if (state.resetKey !== resetKey) {
    setState({ resetKey, collapsed: collapsible });
  } else if (state.collapsed && !collapsible) {
    setState({ resetKey, collapsed: false });
  }

  const collapsed = (state.resetKey === resetKey ? state.collapsed : collapsible) && collapsible;
  const openItemsList = () => setState({ resetKey, collapsed: false });
  const toggleItemsList = () =>
    setState((current) => ({ resetKey, collapsed: !current.collapsed }));

  return { collapsed, openItemsList, toggleItemsList };
}

export type ReviewDialogItemsSectionProps = {
  items: ReviewItemValues[];
  products: ReviewItemValues[];
  guidance: ReviewGuidanceItem[];
  collapseGuidance: ReviewGuidanceItem[];
  amountMatched: boolean;
  collapseResetKey: string;
  expanded: Record<string, boolean>;
  taxDetails: Record<string, boolean>;
  busy: boolean;
  categories: AiExpenseQueueCategory[];
  categoryNames: Map<string, string>;
  isCategorySplit: boolean;
  draft: AiExpenseDraft | null;
  totalOnly: boolean;
  taxModelActive?: boolean;
  taxUpdatingItemId?: string | null;
  register: (target: string) => (node: HTMLElement | null) => void;
  onToggleItem: (itemId: string) => void;
  onOpenItem: (itemId: string) => void;
  onToggleTaxDetail: (itemId: string) => void;
  onCategorySplitChange: (split: boolean) => void;
  onAddItem: () => void;
  onRemoveItem: (itemId: string) => void;
  onItemChange: (
    itemId: string,
    field: keyof Pick<ReviewItemValues, "itemName" | "amountYen" | "categoryId" | "lineType">,
    value: string,
  ) => void;
  onAssignCategoryToItems: (itemIds: string[], categoryId: string) => void;
  onDiscountTargetChange: (discountItemId: string, targetItemId: string) => void;
  onTaxRateChange?: (itemId: string, taxRatePercent: 0 | 8 | 10 | null) => void;
  onConfirmItemTax?: (itemId: string, taxRatePercent: 0 | 8 | 10, amountBasis: AmountBasis) => void;
  onAmountBasisChange?: (itemId: string, amountBasis: AmountBasis) => void;
};

export function ReviewDialogItemsSection({
  items,
  products,
  guidance,
  collapseGuidance,
  amountMatched,
  collapseResetKey,
  expanded,
  taxDetails,
  busy,
  categories,
  categoryNames,
  isCategorySplit,
  draft,
  totalOnly,
  taxModelActive = true,
  taxUpdatingItemId,
  register,
  onToggleItem,
  onOpenItem,
  onToggleTaxDetail,
  onCategorySplitChange,
  onAddItem,
  onRemoveItem,
  onItemChange,
  onAssignCategoryToItems,
  onDiscountTargetChange,
  onTaxRateChange,
  onConfirmItemTax,
  onAmountBasisChange,
}: ReviewDialogItemsSectionProps) {
  const itemsListId = useId();
  const collapseState = getReviewItemsCollapseState({
    items,
    guidance: collapseGuidance,
    categoryNames,
    amountMatched,
  });
  const { collapsed, openItemsList, toggleItemsList } = useReviewItemsListCollapsed({
    collapsible: collapseState.collapsible,
    resetKey: collapseResetKey,
  });
  const rowsVisible = !collapseState.collapsible || !collapsed;
  const handleCategorySplitChange = (split: boolean) => {
    if (split) openItemsList();
    onCategorySplitChange(split);
  };

  return (
    <Box
      component="fieldset"
      disabled={busy}
      inert={busy}
      sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}
    >
      <Box
        component="section"
        ref={register("items")}
        tabIndex={-1}
        aria-label="商品一覧"
        sx={{ scrollMarginTop: 16 }}
      >
        <ReviewItemsSectionHeader
          busy={busy}
          isCategorySplit={isCategorySplit}
          itemCount={items.length}
          onAddItem={onAddItem}
          onCategorySplitChange={handleCategorySplitChange}
          productCount={products.length}
        />
        <ReviewItemsGuidanceAlerts guidance={guidance} />
        {totalOnly && <ReviewItemsTotalOnlyNotice />}
        {!items.length && <ReviewItemsEmptyState />}
        {collapseState.collapsible && (
          <ReviewItemsCollapseControl
            categoryName={collapseState.categoryName}
            controlsId={itemsListId}
            expanded={!collapsed}
            itemCount={items.length}
            onToggle={toggleItemsList}
          />
        )}
        {rowsVisible && items.length > 0 && <ReviewItemsColumnHeader />}
        <Box id={itemsListId}>
          {rowsVisible && (
            <ReviewItemsRows
              items={items}
              products={products}
              guidance={guidance}
              expanded={expanded}
              taxDetails={taxDetails}
              busy={busy}
              categories={categories}
              categoryNames={categoryNames}
              isCategorySplit={isCategorySplit}
              draft={draft}
              totalOnly={totalOnly}
              taxModelActive={taxModelActive}
              taxUpdatingItemId={taxUpdatingItemId}
              register={register}
              onToggleItem={onToggleItem}
              onOpenItem={onOpenItem}
              onToggleTaxDetail={onToggleTaxDetail}
              onCategorySplitChange={handleCategorySplitChange}
              onAddItem={onAddItem}
              onRemoveItem={onRemoveItem}
              onItemChange={onItemChange}
              onAssignCategoryToItems={onAssignCategoryToItems}
              onDiscountTargetChange={onDiscountTargetChange}
              onTaxRateChange={onTaxRateChange}
              onConfirmItemTax={onConfirmItemTax}
              onAmountBasisChange={onAmountBasisChange}
            />
          )}
        </Box>
      </Box>
    </Box>
  );
}
