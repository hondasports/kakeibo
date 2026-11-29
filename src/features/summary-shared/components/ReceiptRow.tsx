import { useId, useState } from "react";
import EditIcon from "@mui/icons-material/Edit";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteIcon from "@mui/icons-material/Delete";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { Link as RouterLink } from "react-router-dom";
import {
  Box,
  Button,
  Checkbox,
  Chip,
  IconButton,
  Link,
  ListItemIcon,
  Menu,
  MenuItem,
  Stack,
  Typography,
} from "@mui/material";
import { formatDateForDisplay } from "../../week";
import { formatDateWithYearForDisplay } from "../../../utils/date";
import { MemoExpandableText } from "./MemoExpandableText";
import type { ReceiptDateFormat, ReceiptItem } from "../types/types";
import { formatYen } from "../../../../lib/domain/common/currency";
import { ENTRY_KIND_LABELS } from "../../../../lib/domain/common/entryKind";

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

function ReceiptRowMoreActions({
  actionLabelSubject,
  onCopy,
  onDelete,
}: {
  actionLabelSubject: string;
  onCopy?: () => void;
  onDelete?: () => void;
}) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const menuId = useId();
  const open = anchorEl !== null;
  const select = (action: () => void) => {
    setAnchorEl(null);
    action();
  };

  return (
    <>
      <IconButton
        aria-controls={open ? menuId : undefined}
        aria-expanded={open ? "true" : undefined}
        aria-haspopup="menu"
        aria-label={`${actionLabelSubject}のその他の操作`}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        size="small"
        sx={{ minHeight: 44, minWidth: 44 }}
      >
        <MoreVertIcon fontSize="small" />
      </IconButton>
      <Menu
        anchorEl={anchorEl}
        anchorOrigin={{ horizontal: "right", vertical: "bottom" }}
        id={menuId}
        onClose={() => setAnchorEl(null)}
        open={open}
        transformOrigin={{ horizontal: "right", vertical: "top" }}
      >
        {onCopy && (
          <MenuItem
            aria-label={`${actionLabelSubject}の内容で新規入力`}
            onClick={() => select(onCopy)}
            sx={{ minHeight: 44 }}
          >
            <ListItemIcon>
              <ContentCopyIcon fontSize="small" />
            </ListItemIcon>
            複写
          </MenuItem>
        )}
        {onDelete && (
          <MenuItem
            aria-label={`${actionLabelSubject}を削除`}
            onClick={() => select(onDelete)}
            sx={{ color: "error.main", minHeight: 44 }}
          >
            <ListItemIcon sx={{ color: "inherit" }}>
              <DeleteIcon fontSize="small" />
            </ListItemIcon>
            削除
          </MenuItem>
        )}
      </Menu>
    </>
  );
}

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
}) {
  const displayName =
    receipt.type === "income" ? (receipt.bankName ?? "不明") : (receipt.shopName ?? "不明");
  const formatDate =
    dateFormat === "yearMonthDay" ? formatDateWithYearForDisplay : formatDateForDisplay;
  const actionLabelSuffix = `${combinedShopName ?? displayName}（${formatDate(receipt.date)}）`;
  const showItemName =
    isDetail ||
    (combinedShopName !== undefined && receipt.itemName?.trim() !== combinedShopName.trim());
  const categoryName = selected && previewCategory ? previewCategory.name : receipt.categoryName;
  const categoryColor =
    selected && previewCategory?.color ? previewCategory.color : receipt.categoryColor;

  return (
    <Box
      className={`receipt-row${isDetail ? " receipt-row--detail" : ""}`}
      data-testid="receipt-row"
      key={receipt._id}
      role="row"
    >
      {selectionEnabled && (
        <Box className="receipt-row-select" role="cell">
          <Checkbox
            checked={selected}
            disabled={!onToggleSelection}
            onChange={(event) => onToggleSelection?.(receipt, event.target.checked)}
            size="small"
            slotProps={{
              input: { "aria-label": `${actionLabelSuffix}を選択` },
            }}
            sx={{ minHeight: 44, minWidth: 44 }}
          />
        </Box>
      )}
      <Typography className="receipt-row-date" color="text.secondary" role="cell" variant="body2">
        {isDetail ? (
          ""
        ) : (
          <ReceiptRowDate
            actionLabelSubject={actionLabelSuffix}
            date={receipt.date}
            formatDate={formatDate}
            weekSummaryPath={weekSummaryPath}
          />
        )}
      </Typography>
      <Box className="receipt-row-name" role="cell">
        <Stack
          className={receipt.type === "income" ? undefined : "receipt-row-identity"}
          direction="row"
          spacing={1}
          sx={{ alignItems: "center" }}
          useFlexGap={receipt.type !== "income"}
        >
          {!isDetail && (receipt.type || combinedShopName) && (
            <Chip
              label={ENTRY_KIND_LABELS[receipt.type ?? "expense"]}
              size="small"
              color={receipt.type === "income" ? "warning" : "default"}
              variant="outlined"
            />
          )}
          {!isDetail && receipt.registrationMode === "totalOnly" ? (
            <Chip label="合計だけで保存" size="small" variant="outlined" />
          ) : null}
          {!isDetail && (
            <Typography sx={{ fontWeight: 700 }} noWrap>
              {combinedShopName ?? displayName}
            </Typography>
          )}
        </Stack>
        {showItemName && (
          <MemoExpandableText kind="item" memo={receipt.itemName ?? "内訳情報なし"} />
        )}
        {showCategory && receipt.type !== "income" && (
          <Stack
            className="receipt-row-category"
            direction="row"
            role="group"
            spacing={0.75}
            sx={{ alignItems: "center", mt: 0.5 }}
          >
            <Box
              aria-hidden
              sx={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                backgroundColor: categoryColor,
                flexShrink: 0,
              }}
            />
            <Typography color="text.secondary" variant="body2">
              {categoryName}
            </Typography>
          </Stack>
        )}
        {receipt.type !== "income" && receipt.memo && (
          <Box className="receipt-row-memo">
            <MemoExpandableText memo={receipt.memo} prefix="メモ: " />
          </Box>
        )}
      </Box>
      <Typography className="receipt-row-amount" role="cell" sx={{ fontWeight: 700 }}>
        {formatYen(receipt.amountYen)}
      </Typography>
      {receipt.type === "income" && (
        <Box className="receipt-row-memo" role="cell">
          {receipt.memo ? (
            <MemoExpandableText memo={receipt.memo} />
          ) : (
            <Typography color="text.secondary" variant="caption">
              —
            </Typography>
          )}
        </Box>
      )}
      <Box className="receipt-row-actions" role="cell">
        {(onEdit || onDelete || onCopy) && (
          <Stack direction="row" spacing={0.5}>
            {onEdit && (
              <Button
                aria-label={`${actionLabelSuffix}を編集`}
                onClick={() => onEdit(receipt)}
                size="small"
                startIcon={<EditIcon fontSize="small" />}
                sx={{ minHeight: 44 }}
                type="button"
                variant="text"
              >
                <span className="receipt-row-action-label">編集</span>
              </Button>
            )}
            {(onCopy || onDelete) && (
              <ReceiptRowMoreActions
                actionLabelSubject={actionLabelSuffix}
                onCopy={onCopy && (() => onCopy(receipt))}
                onDelete={onDelete && (() => onDelete(receipt))}
              />
            )}
          </Stack>
        )}
      </Box>
    </Box>
  );
}
