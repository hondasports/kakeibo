import type { Ref } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Box, Link, Typography } from "@mui/material";
import { formatYen } from "../../../../lib/domain/common/currency";
import type { ReceiptDateFormat, ReceiptItem } from "../types/types";
import {
  ReceiptRowActionsCell,
  ReceiptRowIncomeMemoCell,
  ReceiptRowNameCell,
  ReceiptRowSelectionCell,
} from "./ReceiptRowParts";
import { resolveReceiptRowView } from "./receiptRowModel";

export type CategoryPreview = {
  _id: string;
  name: string;
  color?: string;
};

/**
 * 行の日付セルの中身。週次サマリーへの導線を渡されたときは、日付そのものをその週へのリンクにする。
 * 操作列にボタンを増やすと列幅を超えて金額に重なるため、週への導線は操作列に置かない（Issue #1602）。
 */
export function ReceiptRowDate({
  actionLabelSubject,
  date,
  formatDate,
  weekSummaryPath,
}: {
  actionLabelSubject: string;
  date: string;
  formatDate: (date: string) => string;
  weekSummaryPath?: (date: string) => string;
}) {
  if (!weekSummaryPath) return <>{formatDate(date)}</>;
  return (
    <Link
      aria-label={`${actionLabelSubject}が属する週のサマリーを見る`}
      className="receipt-row-date-link"
      component={RouterLink}
      to={weekSummaryPath(date)}
      underline="always"
    >
      {formatDate(date)}
    </Link>
  );
}

/** 支出・収入1件の日付・名称・金額・操作を一覧行へ組み立てる。 */
export function ReceiptRow({
  receipt,
  dateFormat = "monthDay",
  onCopy,
  onDelete,
  onEdit,
  showCategory = true,
  isDetail = false,
  combinedShopName,
  selectionEnabled = false,
  selected = false,
  previewCategory = null,
  onToggleSelection,
  weekSummaryPath,
  focusTargetRef,
}: {
  receipt: ReceiptItem;
  dateFormat?: ReceiptDateFormat;
  onCopy?: (receipt: ReceiptItem) => void;
  onDelete?: (receipt: ReceiptItem) => void;
  onEdit?: (receipt: ReceiptItem) => void;
  showCategory?: boolean;
  isDetail?: boolean;
  combinedShopName?: string;
  selectionEnabled?: boolean;
  selected?: boolean;
  previewCategory?: CategoryPreview | null;
  onToggleSelection?: (receipt: ReceiptItem, checked: boolean) => void;
  /** 指定すると、親行の日付をその記録が属する週次サマリーへのリンクにする */
  weekSummaryPath?: (date: string) => string;
  /** 週次サマリーの日付ジャンプでフォーカスを移す行にだけ渡す */
  focusTargetRef?: Ref<HTMLDivElement>;
}) {
  const view = resolveReceiptRowView({
    receipt,
    dateFormat,
    isDetail,
    combinedShopName,
    selected,
    previewCategory,
  });

  return (
    <Box
      className={`receipt-row${isDetail ? " receipt-row--detail" : ""}${focusTargetRef ? " receipt-row--focus-target" : ""}`}
      data-testid="receipt-row"
      key={receipt._id}
      ref={focusTargetRef}
      role="row"
      tabIndex={focusTargetRef ? -1 : undefined}
    >
      {selectionEnabled && (
        <ReceiptRowSelectionCell
          receipt={receipt}
          view={view}
          selected={selected}
          onToggleSelection={onToggleSelection}
        />
      )}
      <Typography
        className="receipt-row-date"
        sx={{ color: "text.secondary" }}
        role="cell"
        variant="body2"
      >
        {isDetail ? (
          ""
        ) : (
          <ReceiptRowDate
            actionLabelSubject={view.actionLabelSuffix}
            date={receipt.date}
            formatDate={view.formatDate}
            weekSummaryPath={weekSummaryPath}
          />
        )}
      </Typography>
      <ReceiptRowNameCell
        receipt={receipt}
        view={view}
        isDetail={isDetail}
        combinedShopName={combinedShopName}
        showCategory={showCategory}
      />
      <Typography className="receipt-row-amount" role="cell" sx={{ fontWeight: 700 }}>
        {formatYen(receipt.amountYen)}
      </Typography>
      {receipt.type === "income" && <ReceiptRowIncomeMemoCell memo={receipt.memo} />}
      <ReceiptRowActionsCell
        receipt={receipt}
        view={view}
        onCopy={onCopy}
        onDelete={onDelete}
        onEdit={onEdit}
      />
    </Box>
  );
}
