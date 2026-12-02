import { useId, useState } from "react";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Alert, Box, Button, Paper, Stack, Typography } from "@mui/material";
import type { CategoryPreview } from "./ReceiptRow";
import type { ReceiptDateFormat, ReceiptItem } from "../types/types";
import { ReceiptBulkActions } from "./ReceiptBulkActions";
import { ReceiptListTable } from "./ReceiptListTable";
import {
  buildOrderedReceiptGroups,
  collectVisibleSelectableItems,
  resolveVisibleReceiptGroups,
  resolveVisibleSelectionState,
} from "./receiptListModel";

/** 支出一覧のグループ表示・選択操作・折りたたみを組み立てる。 */
type ReceiptListCardProps = {
  count: number;
  dateFormat?: ReceiptDateFormat;
  emptyMessage?: string;
  heading?: string;
  isLoading: boolean;
  listAriaLabel?: string;
  maxVisibleGroups?: number;
  /** true のとき入力順をそのまま表示する。検索結果のようにサーバー側で並び順が決まっている場合に使う */
  preserveOrder?: boolean;
  receipts: ReceiptItem[];
  onDeleteReceipt?: (receipt: ReceiptItem) => void;
  onCopyReceipt?: (receipt: ReceiptItem) => void;
  onEditReceipt?: (receipt: ReceiptItem) => void;
  selectionEnabled?: boolean;
  selectedCount?: number;
  limitMessage?: string;
  previewCategory?: CategoryPreview | null;
  saving?: boolean;
  isSelected?: (receipt: ReceiptItem) => boolean;
  onToggleSelection?: (receipt: ReceiptItem, checked: boolean) => void;
  onSelectVisible?: (receipts: ReceiptItem[]) => void;
  onDeselectVisible?: (receipts: ReceiptItem[]) => void;
  onClearSelection?: () => void;
  onBulkChangeCategory?: () => void;
  onBulkDelete?: () => void;
  weekSummaryPath?: (date: string) => string;
};

export function ReceiptListCard({
  count,
  dateFormat = "monthDay",
  emptyMessage = "まだ支出がありません",
  heading,
  isLoading,
  listAriaLabel = "週次サマリーの支出一覧",
  maxVisibleGroups = 5,
  receipts,
  onDeleteReceipt,
  onCopyReceipt,
  onEditReceipt,
  selectionEnabled = false,
  selectedCount = 0,
  limitMessage = "",
  previewCategory = null,
  saving = false,
  isSelected,
  onToggleSelection,
  onSelectVisible,
  onDeselectVisible,
  onClearSelection,
  onBulkChangeCategory,
  onBulkDelete,
  weekSummaryPath,
  preserveOrder,
}: ReceiptListCardProps) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  // 週次サマリーへの導線は日付のリンクで出すので、操作列の要否には数えない
  const hasRowActions = Boolean(onEditReceipt || onDeleteReceipt || onCopyReceipt);
  const orderedReceiptGroups = buildOrderedReceiptGroups(receipts, preserveOrder);
  const visibleReceiptGroups = resolveVisibleReceiptGroups(
    orderedReceiptGroups,
    expanded,
    maxVisibleGroups,
  );
  const remainingCount = Math.max(orderedReceiptGroups.length - visibleReceiptGroups.length, 0);
  const visibleItems = collectVisibleSelectableItems(visibleReceiptGroups);
  const { allVisibleSelected, someVisibleSelected } = resolveVisibleSelectionState(
    visibleItems,
    isSelected,
  );

  return (
    <Paper className="paper-panel weekly-receipt-panel" elevation={0}>
      <Box sx={{ p: 2.5 }}>
        <Stack spacing={2}>
          <Typography component="h2" variant="h6">
            {heading ?? `支出一覧（${orderedReceiptGroups.length}件）`}
          </Typography>
          {selectionEnabled && !isLoading && count > 0 && (
            <ReceiptBulkActions
              selectedCount={selectedCount}
              saving={saving}
              visibleItems={visibleItems}
              onBulkChangeCategory={onBulkChangeCategory}
              onBulkDelete={onBulkDelete}
              onSelectVisible={onSelectVisible}
              onClearSelection={onClearSelection}
            />
          )}
          {selectionEnabled && limitMessage && (
            <Alert severity="warning" variant="outlined">
              {limitMessage}
            </Alert>
          )}

          <ReceiptListTable
            listId={listId}
            listAriaLabel={listAriaLabel}
            selectionEnabled={selectionEnabled}
            hasRowActions={hasRowActions}
            dateFormat={dateFormat}
            isLoading={isLoading}
            count={count}
            emptyMessage={emptyMessage}
            visibleReceiptGroups={visibleReceiptGroups}
            visibleItems={visibleItems}
            allVisibleSelected={allVisibleSelected}
            someVisibleSelected={someVisibleSelected}
            saving={saving}
            previewCategory={previewCategory}
            isSelected={isSelected}
            onToggleSelection={onToggleSelection}
            onSelectVisible={onSelectVisible}
            onDeselectVisible={onDeselectVisible}
            onCopyReceipt={onCopyReceipt}
            onDeleteReceipt={onDeleteReceipt}
            onEditReceipt={onEditReceipt}
            weekSummaryPath={weekSummaryPath}
          />
          {!isLoading && count > 0 && (remainingCount > 0 || expanded) && (
            <Button
              aria-controls={listId}
              aria-expanded={expanded}
              endIcon={<ExpandMoreIcon />}
              onClick={() => setExpanded((current) => !current)}
              sx={{
                alignSelf: "center",
                minHeight: 44,
                minWidth: 204,
                ...(expanded && { "& .MuiButton-endIcon": { transform: "rotate(180deg)" } }),
              }}
              variant="outlined"
            >
              {expanded ? "閉じる" : `さらに${remainingCount}件を見る`}
            </Button>
          )}
        </Stack>
      </Box>
    </Paper>
  );
}
