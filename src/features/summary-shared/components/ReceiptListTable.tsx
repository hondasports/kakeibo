import type { Ref } from "react";
import { Box, Checkbox, Skeleton, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { ReceiptGroupRow } from "./ReceiptGroupRow";
import type { CategoryPreview } from "./ReceiptRow";
import type { ReceiptDateFormat, ReceiptGroup, ReceiptItem } from "../types/types";

/** 支出一覧の表ヘッダー・空/読込状態・レシート行を表示する。 */
type ReceiptListTableProps = {
  listId: string;
  listAriaLabel: string;
  selectionEnabled: boolean;
  hasRowActions: boolean;
  dateFormat: ReceiptDateFormat;
  isLoading: boolean;
  count: number;
  emptyMessage: string;
  visibleReceiptGroups: ReceiptGroup[];
  visibleItems: ReceiptItem[];
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  saving: boolean;
  previewCategory: CategoryPreview | null;
  isSelected?: (receipt: ReceiptItem) => boolean;
  onToggleSelection?: (receipt: ReceiptItem, checked: boolean) => void;
  onSelectVisible?: (receipts: ReceiptItem[]) => void;
  onDeselectVisible?: (receipts: ReceiptItem[]) => void;
  onCopyReceipt?: (receipt: ReceiptItem) => void;
  onDeleteReceipt?: (receipt: ReceiptItem) => void;
  onEditReceipt?: (receipt: ReceiptItem) => void;
  weekSummaryPath?: (date: string) => string;
  focusTargetKey?: string | null;
  focusTargetRef?: Ref<HTMLDivElement>;
};

export function ReceiptListTable({
  listId,
  listAriaLabel,
  selectionEnabled,
  hasRowActions,
  dateFormat,
  isLoading,
  count,
  emptyMessage,
  visibleReceiptGroups,
  visibleItems,
  allVisibleSelected,
  someVisibleSelected,
  saving,
  previewCategory,
  isSelected,
  onToggleSelection,
  onSelectVisible,
  onDeselectVisible,
  onCopyReceipt,
  onDeleteReceipt,
  onEditReceipt,
  weekSummaryPath,
  focusTargetKey,
  focusTargetRef,
}: ReceiptListTableProps) {
  return (
    <Box
      aria-label={listAriaLabel}
      id={listId}
      className={`receipt-list${selectionEnabled ? " receipt-list--selectable" : ""}${hasRowActions ? "" : " receipt-list--no-actions"}${dateFormat === "yearMonthDay" ? " receipt-list--with-year" : ""}`}
      role={!isLoading && count > 0 ? "table" : undefined}
    >
      {isLoading ? (
        <>
          <Skeleton variant="text" height={40} />
          <Skeleton variant="text" height={40} />
          <Skeleton variant="text" height={40} />
        </>
      ) : count === 0 ? (
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          {emptyMessage}
        </Typography>
      ) : (
        <>
          <Box className="receipt-list-header" role="row">
            {selectionEnabled && (
              <span role="columnheader">
                <Checkbox
                  checked={allVisibleSelected}
                  disabled={saving || visibleItems.length === 0}
                  indeterminate={someVisibleSelected}
                  onChange={(event) => {
                    if (event.target.checked) {
                      onSelectVisible?.(visibleItems);
                      return;
                    }
                    onDeselectVisible?.(visibleItems);
                  }}
                  size="small"
                  slotProps={{
                    input: { "aria-label": "表示中の明細をすべて選択" },
                  }}
                  sx={{
                    minHeight: designTokens.size.buttonMinHeightSp,
                    minWidth: designTokens.size.buttonMinHeightSp,
                  }}
                />
              </span>
            )}
            <span role="columnheader">日付</span>
            <span role="columnheader">店名・内訳</span>
            <span role="columnheader">金額（円）</span>
            {hasRowActions && <span role="columnheader">操作</span>}
          </Box>
          {visibleReceiptGroups.map((group) => (
            <ReceiptGroupRow
              key={group.id}
              dateFormat={dateFormat}
              group={group}
              onCopy={onCopyReceipt}
              onDelete={onDeleteReceipt}
              onEdit={onEditReceipt}
              isSelected={isSelected}
              previewCategory={previewCategory}
              selectionEnabled={selectionEnabled}
              onToggleSelection={onToggleSelection}
              weekSummaryPath={weekSummaryPath}
              focusTargetKey={focusTargetKey}
              focusTargetRef={focusTargetRef}
            />
          ))}
        </>
      )}
    </Box>
  );
}
