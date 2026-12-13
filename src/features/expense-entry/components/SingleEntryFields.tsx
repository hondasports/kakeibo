import type { Ref } from "react";
import { Stack, TextField, Typography } from "@mui/material";
import { currencyFormatter } from "../../../../lib/domain/common/currency";
import { extractAmountDigits } from "../../../utils/currency";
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
  shopNameInputRef?: Ref<HTMLInputElement>;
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
  shopNameInputRef,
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
      <TextField
        error={!!shopNameError}
        fullWidth
        helperText={shopNameError}
        id="expense-shop-name"
        inputRef={shopNameInputRef}
        label="店舗名 / 支払先"
        slotProps={{ htmlInput: { "aria-label": "店舗名 / 支払先" } }}
        onChange={(event) => onShopNameChange(event.target.value)}
        placeholder="例: スーパー北浜"
        value={shopName}
      />

      <TextField
        error={!!sourceAmountError}
        fullWidth
        helperText={sourceAmountError}
        id="expense-source-amount"
        label="合計金額"
        slotProps={{ htmlInput: { "aria-label": "合計金額", inputMode: "numeric" } }}
        onChange={(event) => {
          const digits = extractAmountDigits(event.target.value);
          onSourceAmountChange(digits);
        }}
        placeholder="例: 4,280"
        value={sourceAmount ? currencyFormatter.format(parseInt(sourceAmount, 10)) : ""}
      />

      <Stack spacing={1}>
        <Typography component="p" variant="body2" sx={{ fontWeight: 700 }}>
          カテゴリ
        </Typography>
        {categoryError && (
          <Typography color="error" variant="caption">
            {categoryError}
          </Typography>
        )}
        <CategoryGrid
          ariaLabel="カテゴリ候補"
          categories={categories}
          selectedCategoryId={itemCategoryId}
          onSelect={onCategoryChange}
        />
      </Stack>

      <ExpenseMemoField memo={memo} memoError={memoError} onMemoChange={onMemoChange} />
    </>
  );
}
