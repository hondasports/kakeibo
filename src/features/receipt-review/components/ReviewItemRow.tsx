import { Box } from "@mui/material";
import type { ReviewItemValues } from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import type { ReviewGuidanceItem } from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";
import { isDiscountLine } from "../../../../lib/domain/receipt/discountItems";
import { getReviewItemTaxConfirmation } from "../../../../lib/domain/aiExpenseDrafts/receiptItemTaxViewModel";
import { buildReviewItemSupplementary, resolveReviewItemIssueState } from "./reviewItemRowModel";
import { ReviewItemSummary } from "./ReviewItemSummary";

export function ReviewItemRow({
  item,
  index,
  issues,
  open,
  registerRef,
  onToggle,
  onOpen,
  busy,
  categoryName,
  targetName,
  taxModelActive = true,
  children,
}: {
  item: ReviewItemValues;
  index: number;
  issues: ReviewGuidanceItem[];
  open: boolean;
  registerRef: (node: HTMLElement | null) => void;
  onToggle: () => void;
  /** 展開内容にフォーカスが入ったら行を開いた状態に固定する */
  onOpen: () => void;
  busy: boolean;
  categoryName?: string;
  targetName?: string;
  taxModelActive?: boolean;
  children: React.ReactNode;
}) {
  const discount = isDiscountLine(item.itemName, item.lineType);
  const confirmation = getReviewItemTaxConfirmation(item, { taxModelActive });
  const { hasRequired, issueLabel } = resolveReviewItemIssueState(issues);
  const supplementary = buildReviewItemSupplementary({
    categoryName,
    confirmationStatusLabel: confirmation.statusLabel,
    discount,
    item,
    targetName,
  });

  return (
    <Box
      component="details"
      ref={registerRef}
      tabIndex={-1}
      open={open}
      sx={{
        border: "1px solid",
        borderColor: hasRequired ? "error.main" : "divider",
        borderRadius: 1.5,
        scrollMarginTop: 16,
      }}
    >
      <ReviewItemSummary
        busy={busy}
        confirmationStatusLabel={confirmation.statusLabel}
        discount={discount}
        hasRequired={hasRequired}
        index={index}
        issueLabel={issueLabel}
        item={item}
        onToggle={onToggle}
        open={open}
        supplementary={supplementary}
        targetName={targetName}
      />
      <Box sx={{ px: 1.5, pb: 1.5 }} onFocusCapture={onOpen}>
        {children}
      </Box>
    </Box>
  );
}
