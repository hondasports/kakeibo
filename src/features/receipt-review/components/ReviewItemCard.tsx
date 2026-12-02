import type { AmountBasis } from "../../../../lib/domain/receipt/tax/types";
import { Box, Stack, Typography } from "@mui/material";
import { formatYen } from "../../../../lib/domain/common/currency";
import type {
  AiExpenseDraft,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import type { AiExpenseQueueCategory } from "../../../types/aiExpenseQueue";
import { isDiscountLine } from "../../../../lib/domain/receipt/discountItems";
import { isLowConfidenceItem } from "../utils/reviewDialogUtils";
import {
  buildTaxContextFromReviewItem,
  getReviewItemTaxConfirmation,
  toReceiptItemTaxViewModel,
} from "../../../../lib/domain/aiExpenseDrafts/receiptItemTaxViewModel";
import { formatTaxWarnings } from "../utils/taxWarnings";
import { ReviewItemCategoryControl } from "./ReviewItemCategoryControl";
import {
  ReviewItemBasicFields,
  ReviewItemDetailSection,
  ReviewItemHeader,
  ReviewItemInlineTaxEditor,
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
  const discount = isDiscountLine(item.itemName, item.lineType);
  const uncategorized = !item.categoryId;
  const lowConfidence = isLowConfidenceItem(item);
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

        {item.taxAllocationStatus !== "allocated" &&
          (item.amountBasis || item.taxRatePercent != null) && (
            <Typography color="warning.main" variant="body2">
              登録額（税込）：未確定
            </Typography>
          )}
        {showRegistrationAmount && item.normalizedAmountYen != null && (
          <Typography color="text.secondary" variant="body2">
            登録額: {formatYen(item.normalizedAmountYen)}（税込）
          </Typography>
        )}

        {taxContext.status === "resolved" && (
          <Typography color="text.secondary" variant="body2">
            税率 {taxVm.taxRateLabel}
          </Typography>
        )}

        {inlineTaxEditing && enableItemTaxEditing && (
          <ReviewItemInlineTaxEditor
            item={item}
            index={index}
            discount={discount}
            isTaxUpdating={isTaxUpdating}
            canConfirm={confirmation.canConfirm}
            onAmountBasisChange={onAmountBasisChange}
            onTaxRateChange={onTaxRateChange}
            onConfirmItemTax={onConfirmItemTax}
          />
        )}

        <ReviewItemDetailSection
          item={item}
          isExpanded={isExpanded}
          showTaxRateSelect={showTaxRateSelect}
          inlineTaxEditing={inlineTaxEditing}
          isTaxUpdating={isTaxUpdating}
          selectedReviewDraft={selectedReviewDraft}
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
