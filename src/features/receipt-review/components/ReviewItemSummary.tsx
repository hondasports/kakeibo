import { Box, Stack } from "@mui/material";
import type { ReviewItemValues } from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import { reviewItemAmountLabel } from "./reviewItemRowModel";
import {
  ReviewItemAmountLabel,
  ReviewItemDesktopSupplementary,
  ReviewItemExpandIndicator,
  ReviewItemIndexLabel,
  ReviewItemMobileSupplementary,
  ReviewItemNameLabel,
  ReviewItemTaxSummary,
} from "./ReviewItemSummaryParts";

/** 明細行の番号・名称・金額・税状態・開閉表示を示す。 */
export function ReviewItemSummary({
  busy,
  confirmationStatusLabel,
  discount,
  hasRequired,
  index,
  issueLabel,
  item,
  onToggle,
  open,
  supplementary,
  targetName,
}: {
  busy: boolean;
  confirmationStatusLabel: string | undefined;
  discount: boolean;
  hasRequired: boolean;
  index: number;
  issueLabel?: "修正必須";
  item: ReviewItemValues;
  onToggle: () => void;
  open: boolean;
  supplementary: string;
  targetName?: string;
}) {
  return (
    <Box
      component="summary"
      onClick={(event) => {
        event.preventDefault();
        onToggle();
      }}
      sx={{
        cursor: "pointer",
        p: 1.5,
        listStyle: "none",
        "&::-webkit-details-marker": { display: "none" },
      }}
    >
      <Stack
        direction="row"
        spacing={1}
        sx={{
          alignItems: { xs: "flex-start", sm: "center" },
          flexWrap: { xs: "wrap", sm: "nowrap" },
        }}
      >
        <ReviewItemIndexLabel index={index} />
        <ReviewItemNameLabel index={index} itemName={item.itemName} />
        <ReviewItemAmountLabel label={reviewItemAmountLabel(item)} />
        <ReviewItemTaxSummary confirmationStatusLabel={confirmationStatusLabel} item={item} />
        <ReviewItemExpandIndicator busy={busy} open={open} />
      </Stack>
      <ReviewItemMobileSupplementary
        hasRequired={hasRequired}
        issueLabel={issueLabel}
        supplementary={supplementary}
      />
      <ReviewItemDesktopSupplementary
        discount={discount}
        hasRequired={hasRequired}
        issueLabel={issueLabel}
        targetName={targetName}
      />
    </Box>
  );
}
