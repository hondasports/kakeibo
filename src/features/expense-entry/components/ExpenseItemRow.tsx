import DeleteIcon from "@mui/icons-material/Delete";
import { Box, IconButton, Stack, TextField, Typography } from "@mui/material";
import { currencyFormatter } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import { extractAmountDigits } from "../../../utils/currency";
import { CategoryGrid } from "./CategoryGrid";
import type {
  ExpenseEntryCategory,
  ExpenseEntryItem,
  ExpenseEntryItemErrors,
} from "../types/types";

export function ExpenseItemRow({
  index,
  item,
  itemErrors,
  categories,
  onItemChange,
  onRemove,
  canRemove,
  disabled = false,
}: {
  index: number;
  item: ExpenseEntryItem;
  itemErrors: ExpenseEntryItemErrors;
  categories: ExpenseEntryCategory[];
  onItemChange: (field: keyof ExpenseEntryItem, value: string) => void;
  onRemove: () => void;
  canRemove: boolean;
  disabled?: boolean;
}) {
  return (
    <Box
      data-testid={`expense-item-${index}`}
      sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1, p: 1.5 }}
    >
      <Stack spacing={1.5}>
        <Stack
          direction="row"
          spacing={1}
          sx={{ justifyContent: "space-between", alignItems: "center" }}
        >
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            項目 {index + 1}
          </Typography>
          {canRemove && (
            <IconButton
              aria-label={`項目${index + 1}を削除`}
              size="small"
              color="error"
              onClick={onRemove}
              disabled={disabled}
              sx={{
                ...focusVisibleOutlineSx,
                minWidth: { xs: designTokens.size.buttonMinHeightSp, md: "auto" },
                minHeight: { xs: designTokens.size.buttonMinHeightSp, md: "auto" },
              }}
            >
              <DeleteIcon fontSize="small" />
            </IconButton>
          )}
        </Stack>

        <TextField
          fullWidth
          size="small"
          id={`item-title-${index}`}
          label="内容"
          slotProps={{ htmlInput: { "aria-label": "内容" } }}
          value={item.title}
          onChange={(event) => onItemChange("title", event.target.value)}
          error={!!itemErrors.title}
          helperText={itemErrors.title}
        />

        <TextField
          fullWidth
          size="small"
          id={`item-amount-${index}`}
          label="金額"
          slotProps={{ htmlInput: { "aria-label": "金額", inputMode: "numeric" } }}
          value={item.amountYen ? currencyFormatter.format(Number(item.amountYen)) : ""}
          onChange={(event) => {
            const digits = extractAmountDigits(event.target.value);
            onItemChange("amountYen", digits);
          }}
          error={!!itemErrors.amountYen}
          helperText={itemErrors.amountYen}
          placeholder="例: 2,000"
        />

        {itemErrors.categoryId && (
          <Typography color="error" id={`item-${index}-category-error`} variant="caption">
            {itemErrors.categoryId}
          </Typography>
        )}
        <CategoryGrid
          ariaDescribedBy={itemErrors.categoryId ? `item-${index}-category-error` : undefined}
          ariaLabel={`項目${index + 1}のカテゴリ候補`}
          categories={categories}
          compact
          selectedCategoryId={item.categoryId}
          onSelect={(categoryId) => onItemChange("categoryId", categoryId)}
        />
      </Stack>
    </Box>
  );
}
