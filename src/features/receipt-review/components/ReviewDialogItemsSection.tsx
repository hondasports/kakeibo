import { Box } from "@mui/material";
import type {
  AiExpenseDraft,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import type { AiExpenseQueueCategory } from "../../../types/aiExpenseQueue";
import type { ReviewGuidanceItem } from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";
import type { AmountBasis } from "../../../../lib/domain/receipt/tax/types";
import {
  ReviewItemsColumnHeader,
  ReviewItemsEmptyState,
  ReviewItemsGuidanceAlerts,
  ReviewItemsRows,
  ReviewItemsSectionHeader,
  ReviewItemsTotalOnlyNotice,
} from "./ReviewDialogItemsSectionParts";

export type ReviewDialogItemsSectionProps = {
  items: ReviewItemValues[];
  products: ReviewItemValues[];
  guidance: ReviewGuidanceItem[];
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
          onCategorySplitChange={onCategorySplitChange}
          productCount={products.length}
        />
        <ReviewItemsGuidanceAlerts guidance={guidance} />
        {totalOnly && <ReviewItemsTotalOnlyNotice />}
        {!items.length && <ReviewItemsEmptyState />}
        {items.length > 0 && <ReviewItemsColumnHeader />}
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
          onCategorySplitChange={onCategorySplitChange}
          onAddItem={onAddItem}
          onRemoveItem={onRemoveItem}
          onItemChange={onItemChange}
          onAssignCategoryToItems={onAssignCategoryToItems}
          onDiscountTargetChange={onDiscountTargetChange}
          onTaxRateChange={onTaxRateChange}
          onConfirmItemTax={onConfirmItemTax}
          onAmountBasisChange={onAmountBasisChange}
        />
      </Box>
    </Box>
  );
}
