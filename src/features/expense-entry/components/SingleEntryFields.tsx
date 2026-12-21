import { Stack, TextField, Typography } from "@mui/material";
import { AmountYenField } from "./AmountYenField";
import { CategoryGrid } from "./CategoryGrid";
import { ExpenseMemoField } from "./ExpenseMemoField";
import type { ExpenseEntryCategory } from "../types/types";

interface SingleEntryFieldsProps {
  categories: ExpenseEntryCategory[];
  itemCategoryId?: string;
  memo: string;
  memoError: string;
  shopName: string;
  shopNameError: string;
  sourceAmount: string;
  sourceAmountError: string;
  categoryError?: string;
  onShopNameChange: (value: string) => void;
  onSourceAmountChange: (value: string) => void;
  onMemoChange: (value: string) => void;
  onCategoryChange: (categoryId: string) => void;
}

export function SingleEntryFields({
  categories,
  itemCategoryId,
  memo,
  memoError,
  shopName,
  shopNameError,
  sourceAmount,
  sourceAmountError,
  categoryError,
  onShopNameChange,
  onSourceAmountChange,
  onMemoChange,
  onCategoryChange,
}: SingleEntryFieldsProps) {
  return (
    <>
      <AmountYenField
        ariaLabel="合計金額"
        error={sourceAmountError}
        id="expense-source-amount"
        label="合計金額"
        onChange={onSourceAmountChange}
        placeholder="例: 4,280"
        value={sourceAmount}
      />

      <Stack spacing={1}>
        <Typography component="p" variant="body1" sx={{ fontWeight: 700 }}>
          カテゴリ
        </Typography>
        {categoryError && (
          <Typography color="error" id="expense-category-error" variant="caption">
            {categoryError}
          </Typography>
        )}
        <CategoryGrid
          ariaDescribedBy={categoryError ? "expense-category-error" : undefined}
          ariaLabel="カテゴリ候補"
          categories={categories}
          selectedCategoryId={itemCategoryId}
          onSelect={onCategoryChange}
        />
      </Stack>

      <TextField
        error={!!shopNameError}
        fullWidth
        helperText={shopNameError}
        id="expense-shop-name"
        label="店舗名 / 支払先"
        size="small"
        slotProps={{ htmlInput: { "aria-label": "店舗名 / 支払先" } }}
        onChange={(event) => onShopNameChange(event.target.value)}
        placeholder="例: スーパー北浜"
        value={shopName}
      />

      <ExpenseMemoField memo={memo} memoError={memoError} onMemoChange={onMemoChange} />
    </>
  );
}
