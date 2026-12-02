import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Box, Stack, Typography } from "@mui/material";
import type { ReviewItemValues } from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import {
  formatTaxRateLabel,
  getAmountBasisLabel,
} from "../../../../lib/domain/aiExpenseDrafts/receiptTaxLabels";
import { reviewItemAmountLabel } from "./reviewItemRowModel";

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
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ width: "1.5em", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}
        >
          {index + 1}
        </Typography>
        <Box sx={{ flex: 1, minWidth: 0, order: { xs: 0, sm: 0 } }}>
          <Typography
            variant="body2"
            sx={{
              fontWeight: 600,
              display: "-webkit-box",
              WebkitLineClamp: { xs: 3, sm: 2 },
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
              overflowWrap: "anywhere",
            }}
          >
            {item.itemName || `明細 ${index + 1}`}
          </Typography>
        </Box>
        <Typography
          variant="body2"
          sx={{
            fontVariantNumeric: "tabular-nums",
            whiteSpace: "nowrap",
            flexShrink: 0,
            fontWeight: 600,
          }}
        >
          {reviewItemAmountLabel(item)}
        </Typography>
        <Box
          sx={{
            display: { xs: "none", sm: "block" },
            width: 88,
            flexShrink: 0,
            textAlign: "right",
          }}
        >
          <Typography variant="body2" sx={{ whiteSpace: "nowrap" }}>
            {formatTaxRateLabel(item.taxRatePercent)}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
            {getAmountBasisLabel(item.amountBasis ?? "unknown")}
          </Typography>
          {confirmationStatusLabel && (
            <Typography variant="caption" color="warning.main" sx={{ display: "block" }}>
              {confirmationStatusLabel}
            </Typography>
          )}
        </Box>
        <Box
          aria-hidden="true"
          sx={{
            width: 88,
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 0.5,
            color: "text.secondary",
            opacity: busy ? 0.5 : 1,
          }}
        >
          <Typography variant="caption">{open ? "閉じる" : "詳細"}</Typography>
          <ExpandMoreIcon
            fontSize="small"
            sx={{
              transform: open ? "rotate(180deg)" : "rotate(0deg)",
              transition: (theme) => theme.transitions.create("transform"),
            }}
          />
        </Box>
      </Stack>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: { xs: "block", sm: "none" }, mt: 0.5, overflowWrap: "anywhere" }}
      >
        {issueLabel && (
          <Box component="span" sx={{ color: hasRequired ? "error.main" : "warning.main" }}>
            {issueLabel} ・{" "}
          </Box>
        )}
        {supplementary}
      </Typography>
      {(issueLabel || discount) && (
        <Typography
          variant="caption"
          sx={{ display: { xs: "none", sm: "block" }, mt: 0.5, overflowWrap: "anywhere" }}
          color="text.secondary"
        >
          {issueLabel && (
            <Box component="span" sx={{ color: hasRequired ? "error.main" : "warning.main" }}>
              {issueLabel} ・{" "}
            </Box>
          )}
          {discount ? `割引対象：${targetName ?? "未確定"}` : ""}
        </Typography>
      )}
    </Box>
  );
}
