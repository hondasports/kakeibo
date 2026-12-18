import { Button, Stack, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import type { ReceiptItem } from "../types/types";

/** 選択中明細への一括操作と表示中明細の選択操作を表示する。 */
type ReceiptBulkActionsProps = {
  selectedCount: number;
  saving: boolean;
  visibleItems: ReceiptItem[];
  onBulkChangeCategory?: () => void;
  onBulkDelete?: () => void;
  onSelectVisible?: (receipts: ReceiptItem[]) => void;
  onClearSelection?: () => void;
};

export function ReceiptBulkActions({
  selectedCount,
  saving,
  visibleItems,
  onBulkChangeCategory,
  onBulkDelete,
  onSelectVisible,
  onClearSelection,
}: ReceiptBulkActionsProps) {
  return (
    <Stack
      className="receipt-bulk-actions"
      direction={{ xs: "column", sm: "row" }}
      spacing={1}
      sx={{ alignItems: { sm: "center" } }}
    >
      <Typography aria-live="polite" variant="body2">
        {selectedCount > 0 ? `明細${selectedCount}件を選択中` : "明細を選択して一括操作できます"}
      </Typography>
      {selectedCount > 0 && (
        <>
          <Button
            disabled={saving}
            onClick={onBulkChangeCategory}
            sx={{ minHeight: designTokens.size.buttonMinHeightSp }}
            type="button"
            variant="contained"
          >
            カテゴリを変更
          </Button>
          <Button
            color="error"
            disabled={saving}
            onClick={onBulkDelete}
            sx={{ minHeight: designTokens.size.buttonMinHeightSp }}
            type="button"
            variant="outlined"
          >
            削除
          </Button>
        </>
      )}
      <Button
        disabled={saving || visibleItems.length === 0}
        onClick={() => onSelectVisible?.(visibleItems)}
        sx={{ minHeight: designTokens.size.buttonMinHeightSp }}
        type="button"
        variant="text"
      >
        表示中の明細をすべて選択
      </Button>
      {selectedCount > 0 && (
        <Button
          disabled={saving}
          onClick={onClearSelection}
          sx={{ minHeight: designTokens.size.buttonMinHeightSp }}
          type="button"
          variant="text"
        >
          選択を解除
        </Button>
      )}
    </Stack>
  );
}
