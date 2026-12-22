import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Box, Typography } from "@mui/material";
import type { ReviewItemValues } from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import {
  formatTaxRateLabel,
  getAmountBasisLabel,
} from "../../../../lib/domain/aiExpenseDrafts/receiptTaxLabels";

/** 明細行番号を表示する。 */
export function ReviewItemIndexLabel({ index }: { index: number }) {
  return (
    <Typography
      variant="body2"
      sx={{
        color: "text.secondary",
        width: "1.5em",
        flexShrink: 0,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {index + 1}
    </Typography>
  );
}

/** 明細名またはfallback名を表示する。 */
export function ReviewItemNameLabel({ index, itemName }: { index: number; itemName: string }) {
  return (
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
        {itemName || `明細 ${index + 1}`}
      </Typography>
    </Box>
  );
}

/** 明細金額を表示する。 */
export function ReviewItemAmountLabel({ label }: { label: string }) {
  return (
    <Typography
      variant="body2"
      sx={{
        fontVariantNumeric: "tabular-nums",
        whiteSpace: "nowrap",
        flexShrink: 0,
        fontWeight: 600,
      }}
    >
      {label}
    </Typography>
  );
}

/** desktop幅の税率・税区分・確認状態を表示する。 */
export function ReviewItemTaxSummary({
  confirmationStatusLabel,
  item,
}: {
  confirmationStatusLabel?: string;
  item: ReviewItemValues;
}) {
  return (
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
      <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
        {getAmountBasisLabel(item.amountBasis ?? "unknown")}
      </Typography>
      {confirmationStatusLabel && (
        <Typography variant="caption" color="warning.main" sx={{ display: "block" }}>
          {confirmationStatusLabel}
        </Typography>
      )}
    </Box>
  );
}

/** 明細詳細の開閉状態を示す。 */
export function ReviewItemExpandIndicator({ busy, open }: { busy: boolean; open: boolean }) {
  return (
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
  );
}

/** 修正必須ラベルを必要なときだけ表示する。 */
function ReviewItemIssueLabel({
  hasRequired,
  issueLabel,
}: {
  hasRequired: boolean;
  issueLabel?: "修正必須";
}) {
  if (!issueLabel) return null;
  return (
    <Box component="span" sx={{ color: hasRequired ? "error.main" : "warning.main" }}>
      {issueLabel} ・{" "}
    </Box>
  );
}

/** mobile幅の補足税状態を表示する。 */
export function ReviewItemMobileSupplementary({
  hasRequired,
  issueLabel,
  supplementary,
}: {
  hasRequired: boolean;
  issueLabel?: "修正必須";
  supplementary: string;
}) {
  return (
    <Typography
      variant="caption"
      sx={{
        color: "text.secondary",
        display: { xs: "block", sm: "none" },
        mt: 0.5,
        overflowWrap: "anywhere",
      }}
    >
      <ReviewItemIssueLabel hasRequired={hasRequired} issueLabel={issueLabel} />
      {supplementary}
    </Typography>
  );
}

/** desktop幅の修正必須・割引対象を表示する。 */
export function ReviewItemDesktopSupplementary({
  discount,
  hasRequired,
  issueLabel,
  targetName,
}: {
  discount: boolean;
  hasRequired: boolean;
  issueLabel?: "修正必須";
  targetName?: string;
}) {
  if (!issueLabel && !discount) return null;
  return (
    <Typography
      variant="caption"
      sx={{
        color: "text.secondary",
        display: { xs: "none", sm: "block" },
        mt: 0.5,
        overflowWrap: "anywhere",
      }}
    >
      <ReviewItemIssueLabel hasRequired={hasRequired} issueLabel={issueLabel} />
      {discount ? `割引対象：${targetName ?? "未確定"}` : ""}
    </Typography>
  );
}
