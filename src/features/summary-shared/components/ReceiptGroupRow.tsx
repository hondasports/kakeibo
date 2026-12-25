import type { Ref } from "react";
import { Box, Chip, Stack, Typography } from "@mui/material";
import { formatDateForDisplay, formatDateWithYearForDisplay } from "../../../utils/date";
import { ReceiptRow, ReceiptRowDate, type CategoryPreview } from "./ReceiptRow";
import type { ReceiptDateFormat, ReceiptGroup, ReceiptItem } from "../types/types";
import { formatYen } from "../../../../lib/domain/common/currency";

export function ReceiptGroupRow({
  group,
  dateFormat = "monthDay",
  onCopy,
  onDelete,
  onEdit,
  selectionEnabled = false,
  previewCategory = null,
  isSelected,
  onToggleSelection,
  weekSummaryPath,
  focusTargetKey,
  focusTargetRef,
}: {
  group: ReceiptGroup;
  dateFormat?: ReceiptDateFormat;
  onCopy?: (receipt: ReceiptItem) => void;
  onDelete?: (receipt: ReceiptItem) => void;
  onEdit?: (receipt: ReceiptItem) => void;
  selectionEnabled?: boolean;
  previewCategory?: CategoryPreview | null;
  isSelected?: (receipt: ReceiptItem) => boolean;
  onToggleSelection?: (receipt: ReceiptItem, checked: boolean) => void;
  weekSummaryPath?: (date: string) => string;
  focusTargetKey?: string | null;
  focusTargetRef?: Ref<HTMLDivElement>;
}) {
  const formatDate =
    dateFormat === "yearMonthDay" ? formatDateWithYearForDisplay : formatDateForDisplay;
  const singleItem = group.items[0];
  const hasBreakdown =
    group.items.length > 1 || group.items.some((item) => item.itemName !== undefined);
  const isFocusTarget = focusTargetKey === group.id;

  if (
    singleItem &&
    (!hasBreakdown || (group.items.length === 1 && singleItem.amountYen === group.amountYen))
  ) {
    return (
      <ReceiptRow
        receipt={singleItem}
        dateFormat={dateFormat}
        combinedShopName={hasBreakdown ? group.shopName : undefined}
        onCopy={onCopy}
        onDelete={onDelete}
        onEdit={onEdit}
        previewCategory={previewCategory}
        selected={isSelected?.(singleItem) ?? false}
        selectionEnabled={selectionEnabled}
        onToggleSelection={onToggleSelection}
        weekSummaryPath={weekSummaryPath}
        focusTargetRef={isFocusTarget ? focusTargetRef : undefined}
      />
    );
  }

  return (
    <Box
      aria-label={`${group.shopName}の支出`}
      className="receipt-group"
      data-testid="receipt-group"
      role="rowgroup"
    >
      <Box
        className={`receipt-row receipt-group-header${isFocusTarget ? " receipt-row--focus-target" : ""}`}
        ref={isFocusTarget ? focusTargetRef : undefined}
        role="row"
        tabIndex={isFocusTarget ? -1 : undefined}
      >
        {selectionEnabled && <Box aria-hidden className="receipt-row-select" role="cell" />}
        <Typography
          className="receipt-row-date"
          sx={{ color: "text.secondary" }}
          role="cell"
          variant="body2"
        >
          <ReceiptRowDate
            actionLabelSubject={`${group.shopName}（${formatDate(group.date)}）`}
            date={group.date}
            formatDate={formatDate}
            weekSummaryPath={weekSummaryPath}
          />
        </Typography>
        <Box className="receipt-row-name" role="cell">
          <Stack
            className="receipt-row-identity"
            direction="row"
            spacing={1}
            sx={{ alignItems: "center" }}
            useFlexGap
          >
            <Chip label="支出" size="small" variant="outlined" />
            {singleItem?.registrationMode === "totalOnly" ? (
              <Chip label="合計だけで保存" size="small" variant="outlined" />
            ) : null}
            <Typography sx={{ fontWeight: 700 }} noWrap>
              {group.shopName}
            </Typography>
          </Stack>
        </Box>
        <Typography className="receipt-row-amount" role="cell" sx={{ fontWeight: 700 }}>
          {formatYen(group.amountYen)}
        </Typography>
        <Box className="receipt-row-actions" role="cell" />
      </Box>

      <Box className="receipt-group-details">
        {group.items.map((item) => (
          <ReceiptRow
            key={item._id}
            dateFormat={dateFormat}
            isDetail
            receipt={item}
            showCategory={item.itemName !== undefined}
            onCopy={onCopy}
            onDelete={onDelete}
            onEdit={onEdit}
            previewCategory={previewCategory}
            selected={isSelected?.(item) ?? false}
            selectionEnabled={selectionEnabled}
            onToggleSelection={onToggleSelection}
            weekSummaryPath={weekSummaryPath}
          />
        ))}
      </Box>
    </Box>
  );
}
