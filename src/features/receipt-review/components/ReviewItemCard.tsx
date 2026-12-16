import type { AmountBasis } from "../../../../lib/domain/receipt/tax/types";
import { Box, Stack, Typography } from "@mui/material";
import type {
  AiExpenseDraft,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import type { AiExpenseQueueCategory } from "../../../types/aiExpenseQueue";
import { isDiscountLine } from "../../../../lib/domain/receipt/discountItems";
import { hasLowConfidenceItem } from "../../../../lib/domain/aiExpenseDrafts/reviewItems";
import {
  buildTaxContextFromReviewItem,
  getReviewItemTaxConfirmation,
  toReceiptItemTaxViewModel,
} from "../../../../lib/domain/aiExpenseDrafts/receiptItemTaxViewModel";
import { formatTaxWarnings } from "../utils/taxWarnings";
import { ReviewItemCategoryControl } from "./ReviewItemCategoryControl";
import {
  ReviewItemBasicFields,
  ReviewItemHeader,
  ReviewItemTaxEditingSection,
  ReviewItemTaxStatusMessages,
} from "./ReviewItemCardSections";

type ReviewItemCardProps = {
  item: ReviewItemValues;
  index: number;
  categories: AiExpenseQueueCategory[];
  categoryNamesById: Map<string, string>;
  productItems: ReviewItemValues[];
  selectedReviewDraft: AiExpenseDraft | null;
  taxUpdatingItemId?: string | null;
  isCategorySplit: boolean;
  isExpanded: boolean;
  enableItemTaxEditing?: boolean;
  inlineTaxEditing?: boolean;
  taxModelActive?: boolean;
  /** 行コンポーネント内に埋め込む場合は外枠を描画しない */
  embedded?: boolean;
  disabled?: boolean;
  onAmountBasisChange?: (itemId: string, value: AmountBasis) => void;
  onItemChange: (
    itemId: string,
    field: keyof Pick<ReviewItemValues, "itemName" | "amountYen" | "categoryId" | "lineType">,
    value: string,
  ) => void;
  onRemoveItem: (itemId: string) => void;
  onAssignCategoryToItems: (itemIds: string[], categoryId: string) => void;
  onDiscountTargetChange: (discountItemId: string, targetItemId: string) => void;
  onTaxRateChange?: (itemId: string, taxRatePercent: 0 | 8 | 10 | null) => void;
  onConfirmItemTax?: (itemId: string, taxRatePercent: 0 | 8 | 10, amountBasis: AmountBasis) => void;
  onToggleDetail: () => void;
};

/** 明細カードの税・警告表示に必要な派生状態を計算する。 */
function deriveReviewItemCardState({
  categoryNamesById,
  disabled,
  enableItemTaxEditing,
  item,
  taxModelActive,
  taxUpdatingItemId,
}: {
  categoryNamesById: Map<string, string>;
  disabled: boolean;
  enableItemTaxEditing: boolean;
  item: ReviewItemValues;
  taxModelActive: boolean;
  taxUpdatingItemId?: string | null;
}) {
  const discount = isDiscountLine(item.itemName, item.lineType);
  const uncategorized = !item.categoryId;
  const lowConfidence = hasLowConfidenceItem(item);
  const categoryName = categoryNamesById.get(item.categoryId);
  const taxContext = buildTaxContextFromReviewItem(item);
  const taxVm = toReceiptItemTaxViewModel(item);
  const confirmation = getReviewItemTaxConfirmation(item, { taxModelActive });
  const isTaxUpdating = disabled || taxUpdatingItemId === item.id;
  const unresolvedTax = taxModelActive && taxContext.status === "unresolved";
  const showTaxRateSelect = enableItemTaxEditing && unresolvedTax;
  const showRegistrationAmount =
    item.taxAllocationStatus === "allocated" &&
    taxContext.status === "resolved" &&
    item.amountBasis === "tax_excluded" &&
    item.normalizedAmountYen != null;
  return {
    categoryName,
    confirmation,
    discount,
    isTaxUpdating,
    lowConfidence,
    showRegistrationAmount,
    showTaxRateSelect,
    taxContext,
    taxVm,
    uncategorized,
    unresolvedTax,
  };
}

/** レビュー明細1件の状態表示・入力・税詳細を組み立てる。 */
export function ReviewItemCard({
  item,
  index,
  categories,
  categoryNamesById,
  productItems,
  selectedReviewDraft,
  taxUpdatingItemId,
  isCategorySplit,
  isExpanded,
  enableItemTaxEditing = false,
  inlineTaxEditing = false,
  taxModelActive = true,
  embedded = false,
  disabled = false,
  onAmountBasisChange,
  onItemChange,
  onRemoveItem,
  onAssignCategoryToItems,
  onDiscountTargetChange,
  onTaxRateChange,
  onConfirmItemTax,
  onToggleDetail,
}: ReviewItemCardProps) {
  const {
    categoryName,
    confirmation,
    discount,
    isTaxUpdating,
    lowConfidence,
    showRegistrationAmount,
    showTaxRateSelect,
    taxContext,
    taxVm,
    uncategorized,
    unresolvedTax,
  } = deriveReviewItemCardState({
    categoryNamesById,
    disabled,
    enableItemTaxEditing,
    item,
    taxModelActive,
    taxUpdatingItemId,
  });

  return (
    <Box
      key={item.id}
      sx={
        embedded
          ? undefined
          : {
              border: "1px solid",
              borderColor: uncategorized || lowConfidence ? "warning.main" : "divider",
              borderRadius: 1,
              p: 1.5,
            }
      }
    >
      <Stack spacing={1}>
        <ReviewItemHeader
          item={item}
          index={index}
          uncategorized={uncategorized}
          lowConfidence={lowConfidence}
          unresolvedTax={unresolvedTax}
          disabled={disabled}
          onRemoveItem={onRemoveItem}
        />

        {item.warnings && item.warnings.length > 0 && (
          <Typography color="warning.main" variant="body2">
            {formatTaxWarnings(item.warnings)}
          </Typography>
        )}

        <ReviewItemBasicFields
          item={item}
          index={index}
          disabled={disabled}
          showRegistrationAmount={showRegistrationAmount}
          onItemChange={onItemChange}
        />

        <ReviewItemTaxStatusMessages
          item={item}
          showRegistrationAmount={showRegistrationAmount}
          taxContext={taxContext}
          taxVm={taxVm}
        />

        <ReviewItemTaxEditingSection
          canConfirm={confirmation.canConfirm}
          discount={discount}
          index={index}
          inlineTaxEditing={inlineTaxEditing && enableItemTaxEditing}
          isExpanded={isExpanded}
          isTaxUpdating={isTaxUpdating}
          item={item}
          selectedReviewDraft={selectedReviewDraft}
          showTaxRateSelect={showTaxRateSelect}
          onAmountBasisChange={onAmountBasisChange}
          onConfirmItemTax={onConfirmItemTax}
          onTaxRateChange={onTaxRateChange}
          onToggleDetail={onToggleDetail}
        />

        <ReviewItemCategoryControl
          disabled={disabled}
          item={item}
          categories={categories}
          categoryName={categoryName}
          productItems={productItems}
          isCategorySplit={isCategorySplit}
          onAssignCategoryToItems={onAssignCategoryToItems}
          onDiscountTargetChange={onDiscountTargetChange}
        />
      </Stack>
    </Box>
  );
}
