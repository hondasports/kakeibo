import { useId, useState } from "react";
import EditIcon from "@mui/icons-material/Edit";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteIcon from "@mui/icons-material/Delete";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import {
  Box,
  Button,
  Checkbox,
  Chip,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
  Stack,
  Typography,
} from "@mui/material";
import { ENTRY_KIND_LABELS } from "../../../../lib/domain/common/entryKind";
import { designTokens } from "../../../designTokens";
import { MemoExpandableText } from "./MemoExpandableText";
import type { ReceiptItem } from "../types/types";
import type { resolveReceiptRowView } from "./receiptRowModel";

type RowView = ReturnType<typeof resolveReceiptRowView>;

/** 行の選択checkboxを表示する。 */
export function ReceiptRowSelectionCell({
  receipt,
  view,
  selected,
  onToggleSelection,
}: {
  receipt: ReceiptItem;
  view: RowView;
  selected: boolean;
  onToggleSelection?: (receipt: ReceiptItem, checked: boolean) => void;
}) {
  return (
    <Box className="receipt-row-select" role="cell">
      <Checkbox
        checked={selected}
        disabled={!onToggleSelection}
        onChange={(event) => onToggleSelection?.(receipt, event.target.checked)}
        size="small"
        slotProps={{
          input: { "aria-label": `${view.actionLabelSuffix}を選択` },
        }}
        sx={{
          minHeight: designTokens.size.buttonMinHeightSp,
          minWidth: designTokens.size.buttonMinHeightSp,
        }}
      />
    </Box>
  );
}

/** 店名・品名・カテゴリ・支出メモを表示する。 */
export function ReceiptRowNameCell({
  receipt,
  view,
  isDetail,
  combinedShopName,
  showCategory,
}: {
  receipt: ReceiptItem;
  view: RowView;
  isDetail: boolean;
  combinedShopName?: string;
  showCategory: boolean;
}) {
  return (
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
            {combinedShopName ?? view.displayName}
          </Typography>
        )}
      </Stack>
      {view.showItemName && (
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
              backgroundColor: view.categoryColor,
              flexShrink: 0,
            }}
          />
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            {view.categoryName}
          </Typography>
        </Stack>
      )}
      {receipt.type !== "income" && receipt.memo && (
        <Box className="receipt-row-memo">
          <MemoExpandableText memo={receipt.memo} prefix="メモ: " />
        </Box>
      )}
    </Box>
  );
}

/** 収入行のメモを表示する。 */
export function ReceiptRowIncomeMemoCell({ memo }: { memo?: string }) {
  return (
    <Box className="receipt-row-memo" role="cell">
      {memo ? (
        <MemoExpandableText memo={memo} />
      ) : (
        <Typography sx={{ color: "text.secondary" }} variant="caption">
          —
        </Typography>
      )}
    </Box>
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
        sx={{
          minHeight: designTokens.size.buttonMinHeightSp,
          minWidth: designTokens.size.buttonMinHeightSp,
        }}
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
            sx={{ minHeight: designTokens.size.buttonMinHeightSp }}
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
            sx={{ color: "error.main", minHeight: designTokens.size.buttonMinHeightSp }}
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

/** 編集・複写・削除操作を表示する。 */
export function ReceiptRowActionsCell({
  receipt,
  view,
  onCopy,
  onDelete,
  onEdit,
}: {
  receipt: ReceiptItem;
  view: RowView;
  onCopy?: (receipt: ReceiptItem) => void;
  onDelete?: (receipt: ReceiptItem) => void;
  onEdit?: (receipt: ReceiptItem) => void;
}) {
  return (
    <Box className="receipt-row-actions" role="cell">
      {(onEdit || onDelete || onCopy) && (
        <Stack direction="row" spacing={0.5}>
          {onEdit && (
            <Button
              aria-label={`${view.actionLabelSuffix}を編集`}
              onClick={() => onEdit(receipt)}
              size="small"
              startIcon={<EditIcon fontSize="small" />}
              sx={{ minHeight: designTokens.size.buttonMinHeightSp }}
              type="button"
              variant="text"
            >
              <span className="receipt-row-action-label">編集</span>
            </Button>
          )}
          {(onCopy || onDelete) && (
            <ReceiptRowMoreActions
              actionLabelSubject={view.actionLabelSuffix}
              onCopy={onCopy && (() => onCopy(receipt))}
              onDelete={onDelete && (() => onDelete(receipt))}
            />
          )}
        </Stack>
      )}
    </Box>
  );
}
