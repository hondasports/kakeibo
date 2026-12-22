import type { AmountBasis } from "../../../../lib/domain/receipt/tax/types";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import DeleteIcon from "@mui/icons-material/Delete";
import { designTokens } from "../../../designTokens";
import {
  Button,
  Chip,
  Collapse,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type {
  AiExpenseDraft,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import {
  isDiscountLine,
  isValidSignedLineItemAmount,
  sanitizeSignedYenInputAllowingNegative,
} from "../../../../lib/domain/receipt/discountItems";
import { formatYen } from "../../../../lib/domain/common/currency";
import {
  buildTaxContextFromReviewItem,
  toReceiptItemTaxViewModel,
} from "../../../../lib/domain/aiExpenseDrafts/receiptItemTaxViewModel";
import { ReceiptItemTaxDetail } from "./ReceiptItemTaxDetail";
import { TaxRateSelect } from "./TaxRateSelect";

type OnItemChange = (
  itemId: string,
  field: keyof Pick<ReviewItemValues, "itemName" | "amountYen" | "categoryId" | "lineType">,
  value: string,
) => void;

/** 明細番号・警告ラベル・削除操作を表示する。 */
export function ReviewItemHeader({
  item,
  index,
  uncategorized,
  lowConfidence,
  unresolvedTax,
  disabled,
  onRemoveItem,
}: {
  item: ReviewItemValues;
  index: number;
  uncategorized: boolean;
  lowConfidence: boolean;
  unresolvedTax: boolean;
  disabled: boolean;
  onRemoveItem: (itemId: string) => void;
}) {
  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{ justifyContent: "space-between", alignItems: "center" }}
    >
      <Stack direction="row" spacing={0.75} sx={{ flexWrap: "wrap" }}>
        <Chip label={`明細 ${index + 1}`} size="small" />
        {uncategorized && <Chip color="warning" label="未分類" size="small" variant="outlined" />}
        {lowConfidence && <Chip color="warning" label="低信頼度" size="small" variant="outlined" />}
        {unresolvedTax && <Chip color="warning" label="要確認" size="small" variant="outlined" />}
      </Stack>
      <IconButton
        disabled={disabled}
        aria-label={`${item.itemName || `明細 ${index + 1}`}を削除`}
        onClick={() => onRemoveItem(item.id)}
        size="small"
        sx={{
          minHeight: designTokens.size.buttonMinHeightSp,
          minWidth: designTokens.size.buttonMinHeightSp,
        }}
      >
        <DeleteIcon fontSize="small" />
      </IconButton>
    </Stack>
  );
}

/** 明細名・印字金額・負額行種別の入力欄を表示する。 */
export function ReviewItemBasicFields({
  item,
  index,
  disabled,
  showRegistrationAmount,
  onItemChange,
}: {
  item: ReviewItemValues;
  index: number;
  disabled: boolean;
  showRegistrationAmount: boolean;
  onItemChange: OnItemChange;
}) {
  return (
    <>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
        <TextField
          disabled={disabled}
          fullWidth
          label="明細名"
          error={!item.itemName.trim()}
          onChange={(event) => onItemChange(item.id, "itemName", event.target.value)}
          slotProps={{ htmlInput: { autoComplete: "off", name: `item-name-${index}` } }}
          value={item.itemName}
        />
        <TextField
          disabled={disabled}
          label="レシートの金額"
          error={
            !item.amountYen.trim() ||
            !isValidSignedLineItemAmount(item.itemName, Number(item.amountYen), item.lineType)
          }
          onChange={(event) =>
            onItemChange(
              item.id,
              "amountYen",
              sanitizeSignedYenInputAllowingNegative(event.target.value),
            )
          }
          slotProps={{
            htmlInput: {
              autoComplete: "off",
              inputMode:
                isDiscountLine(item.itemName, item.lineType) ||
                item.lineType === "unknown" ||
                !item.persistedItemId
                  ? "text"
                  : "numeric",
              name: `item-amount-${index}`,
            },
          }}
          sx={{ minWidth: { sm: 140 } }}
          value={item.amountYen}
          helperText={
            isDiscountLine(item.itemName, item.lineType)
              ? "割引額はマイナスで入力"
              : showRegistrationAmount
                ? "税抜の印字額です。登録は下の税込額を使います"
                : !item.persistedItemId
                  ? "割引額はマイナスで入力"
                  : undefined
          }
        />
      </Stack>

      {Number(item.amountYen) < 0 && (
        <TextField
          disabled={disabled}
          fullWidth
          label="この負額行の種類"
          onChange={(event) => onItemChange(item.id, "lineType", event.target.value)}
          select
          value={item.lineType ?? (isDiscountLine(item.itemName) ? "discount" : "unknown")}
        >
          <MenuItem value="unknown">判定できない（要確認）</MenuItem>
          <MenuItem value="promotion_adjustment">販促・よりどり調整</MenuItem>
          <MenuItem value="discount">値引き・クーポン</MenuItem>
          <MenuItem value="item">通常商品</MenuItem>
        </TextField>
      )}
    </>
  );
}

/** 行内で税率・表示価格・税設定確認を編集する。 */
export function ReviewItemInlineTaxEditor({
  item,
  index,
  discount,
  isTaxUpdating,
  canConfirm,
  onAmountBasisChange,
  onTaxRateChange,
  onConfirmItemTax,
}: {
  item: ReviewItemValues;
  index: number;
  discount: boolean;
  isTaxUpdating: boolean;
  canConfirm: boolean;
  onAmountBasisChange?: (itemId: string, value: AmountBasis) => void;
  onTaxRateChange?: (itemId: string, taxRatePercent: 0 | 8 | 10 | null) => void;
  onConfirmItemTax?: (itemId: string, taxRatePercent: 0 | 8 | 10, amountBasis: AmountBasis) => void;
}) {
  return (
    <>
      <Stack spacing={0.5}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
          <TaxRateSelect
            disabled={isTaxUpdating}
            discount={discount}
            label={`${item.itemName || `明細 ${index + 1}`}の${discount ? "割引対象税率" : "税率"}`}
            value={item.taxRatePercent}
            onChange={(value) => onTaxRateChange?.(item.id, value)}
          />
          <TextField
            select
            fullWidth
            disabled={isTaxUpdating}
            label={`${item.itemName || `明細 ${index + 1}`}の${discount ? "割引額の扱い" : "表示価格"}`}
            value={item.amountBasis ?? "unknown"}
            onChange={(event) => onAmountBasisChange?.(item.id, event.target.value as AmountBasis)}
          >
            <MenuItem
              value="tax_included"
              onClick={() => {
                if ((item.amountBasis ?? "unknown") === "tax_included")
                  onAmountBasisChange?.(item.id, "tax_included");
              }}
            >
              {discount ? "税込金額から引く" : "税込"}
            </MenuItem>
            <MenuItem
              value="tax_excluded"
              onClick={() => {
                if ((item.amountBasis ?? "unknown") === "tax_excluded")
                  onAmountBasisChange?.(item.id, "tax_excluded");
              }}
            >
              {discount ? "税抜金額から引く" : "税抜"}
            </MenuItem>
            <MenuItem
              value="unknown"
              onClick={() => {
                if ((item.amountBasis ?? "unknown") === "unknown")
                  onAmountBasisChange?.(item.id, "unknown");
              }}
            >
              不明
            </MenuItem>
          </TextField>
        </Stack>
        <Typography sx={{ color: "text.secondary" }} variant="caption">
          {item.persistedItemId
            ? "税率・税込／税抜の変更は、その都度下書きに保存されます"
            : "税率・税込／税抜は「下書きを保存」で保存されます"}
        </Typography>
      </Stack>
      {canConfirm && onConfirmItemTax && (
        <Button
          disabled={isTaxUpdating}
          type="button"
          variant="outlined"
          onClick={() => {
            if (item.taxRatePercent != null && item.amountBasis && item.amountBasis !== "unknown")
              onConfirmItemTax(item.id, item.taxRatePercent, item.amountBasis);
          }}
        >
          この税設定を確認する
        </Button>
      )}
    </>
  );
}

/** 明細の登録額・税率状態に関する補足メッセージを表示する。 */
export function ReviewItemTaxStatusMessages({
  item,
  showRegistrationAmount,
  taxContext,
  taxVm,
}: {
  item: ReviewItemValues;
  showRegistrationAmount: boolean;
  taxContext: ReturnType<typeof buildTaxContextFromReviewItem>;
  taxVm: ReturnType<typeof toReceiptItemTaxViewModel>;
}) {
  return (
    <>
      {item.taxAllocationStatus !== "allocated" &&
        (item.amountBasis || item.taxRatePercent != null) && (
          <Typography color="warning.main" variant="body2">
            登録額（税込）：未確定
          </Typography>
        )}
      {showRegistrationAmount && item.normalizedAmountYen != null && (
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          登録額: {formatYen(item.normalizedAmountYen)}（税込）
        </Typography>
      )}

      {taxContext.status === "resolved" && (
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          税率 {taxVm.taxRateLabel}
        </Typography>
      )}
    </>
  );
}

/** 明細の行内税編集と詳細表示をまとめる。 */
export function ReviewItemTaxEditingSection({
  canConfirm,
  discount,
  index,
  inlineTaxEditing,
  isExpanded,
  isTaxUpdating,
  item,
  selectedReviewDraft,
  showTaxRateSelect,
  onAmountBasisChange,
  onConfirmItemTax,
  onTaxRateChange,
  onToggleDetail,
}: {
  canConfirm: boolean;
  discount: boolean;
  index: number;
  inlineTaxEditing: boolean;
  isExpanded: boolean;
  isTaxUpdating: boolean;
  item: ReviewItemValues;
  selectedReviewDraft: AiExpenseDraft | null;
  showTaxRateSelect: boolean;
  onAmountBasisChange?: (itemId: string, value: AmountBasis) => void;
  onConfirmItemTax?: (itemId: string, taxRatePercent: 0 | 8 | 10, amountBasis: AmountBasis) => void;
  onTaxRateChange?: (itemId: string, taxRatePercent: 0 | 8 | 10 | null) => void;
  onToggleDetail: () => void;
}) {
  return (
    <>
      {inlineTaxEditing && (
        <ReviewItemInlineTaxEditor
          item={item}
          index={index}
          discount={discount}
          isTaxUpdating={isTaxUpdating}
          canConfirm={canConfirm}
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
    </>
  );
}

/** 詳細の開閉操作と税詳細を表示する。 */
export function ReviewItemDetailSection({
  item,
  isExpanded,
  showTaxRateSelect,
  inlineTaxEditing,
  isTaxUpdating,
  selectedReviewDraft,
  onTaxRateChange,
  onToggleDetail,
}: {
  item: ReviewItemValues;
  isExpanded: boolean;
  showTaxRateSelect: boolean;
  inlineTaxEditing: boolean;
  isTaxUpdating: boolean;
  selectedReviewDraft: AiExpenseDraft | null;
  onTaxRateChange?: (itemId: string, taxRatePercent: 0 | 8 | 10 | null) => void;
  onToggleDetail: () => void;
}) {
  return (
    <>
      <Button
        endIcon={isExpanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
        onClick={onToggleDetail}
        size="small"
        type="button"
        variant="text"
      >
        詳細（通常は不要）
      </Button>
      <Collapse in={isExpanded}>
        <Stack spacing={1} sx={{ pt: 0.5 }}>
          {showTaxRateSelect && !inlineTaxEditing && (
            <TaxRateSelect
              disabled={isTaxUpdating}
              onChange={(value) => onTaxRateChange?.(item.id, value)}
              value={item.taxRatePercent}
            />
          )}
          <ReceiptItemTaxDetail draft={selectedReviewDraft} item={item} />
        </Stack>
      </Collapse>
    </>
  );
}
