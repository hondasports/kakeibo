import { Alert, Button, DialogActions, MenuItem, TextField } from "@mui/material";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { AiExpenseRegistrationMode } from "../../../../lib/domain/aiExpenseDrafts/receiptDataContract";
import type { ReceiptItem } from "../types/types";
import { extractAmountDigits } from "../../../utils/currency";
import type { useExpenseEntryEditDialogState } from "../hooks/useExpenseEntryEditDialogState";
import { DraftItemsAmountSummary } from "./ExpenseEntryDraftItemsAmountSummary";
import { DraftItemsEditor, type CategoryOption } from "./ExpenseEntryDraftItemsEditor";

type EditState = ReturnType<typeof useExpenseEntryEditDialogState>;

/** 編集保存の失敗を表示する。 */
export function ExpenseEntryEditError({ error }: { error: string }) {
  if (!error) return null;
  return (
    <Alert severity="error" variant="outlined">
      {error}
    </Alert>
  );
}

/** 編集対象の日付と金額を入力する。 */
export function ExpenseEntryEditBasicFields({ state }: { state: EditState }) {
  return (
    <>
      <TextField
        fullWidth
        label="日付"
        error={Boolean(state.dateError)}
        helperText={state.dateError}
        onChange={(event) => {
          state.setDate(event.target.value);
          state.setDateError("");
        }}
        slotProps={{ inputLabel: { shrink: true } }}
        type="date"
        value={state.date}
      />
      <TextField
        fullWidth
        label="金額"
        error={Boolean(state.amountError)}
        helperText={state.amountError}
        onChange={(event) => {
          state.setAmountYen(extractAmountDigits(event.target.value));
          state.setAmountError("");
        }}
        slotProps={{ htmlInput: { inputMode: "numeric" } }}
        value={state.amountYen}
      />
    </>
  );
}

/** AI下書きの登録方法と明細編集を表示する。 */
export function ExpenseEntryDraftRegistrationSection({
  categories,
  isIncome,
  receipt,
  state,
}: {
  categories: CategoryOption[];
  isIncome: boolean;
  receipt: ReceiptItem | null;
  state: EditState;
}) {
  if (!receipt?.aiExpenseDraftId) return null;
  return (
    <>
      {!isIncome ? (
        <TextField
          fullWidth
          label="登録方法"
          onChange={(event) =>
            state.setRegistrationMode(event.target.value as AiExpenseRegistrationMode)
          }
          select
          value={state.registrationMode}
        >
          <MenuItem value="detailed">明細ごとに保存</MenuItem>
          <MenuItem value="totalOnly">レシート合計だけで保存</MenuItem>
        </TextField>
      ) : null}
      {state.registrationMode === "totalOnly" ? (
        <Alert severity="info" variant="outlined">
          この金額だけを集計します。OCRの商品明細と税内訳は集計に使われません。
        </Alert>
      ) : null}
      {state.registrationMode === "detailed" ? (
        <DraftItemsEditor
          categories={categories}
          categoryId={state.categoryId}
          draftItems={state.draftItems}
          draftItemsLoading={state.draftItemsLoading}
          setDraftItems={state.setDraftItems}
        />
      ) : null}
      {state.registrationMode === "detailed" && !state.draftItemsLoading ? (
        <DraftItemsAmountSummary
          amountYen={state.amountYen}
          categoryId={state.categoryId}
          draftId={receipt.aiExpenseDraftId as Id<"aiExpenseDrafts">}
          draftItems={state.draftItems}
        />
      ) : null}
    </>
  );
}

/** 支出編集のカテゴリを選択する。 */
export function ExpenseEntryEditCategoryField({
  categories,
  isIncome,
  state,
}: {
  categories: CategoryOption[];
  isIncome: boolean;
  state: EditState;
}) {
  if (isIncome) return null;
  return (
    <TextField
      fullWidth
      label="カテゴリ"
      onChange={(event) => state.setCategoryId(event.target.value)}
      select
      value={state.categoryId}
    >
      {categories.map((category) => (
        <MenuItem key={category._id} value={category._id}>
          {category.name}
        </MenuItem>
      ))}
    </TextField>
  );
}

/** 編集対象の件名とメモを入力する。 */
export function ExpenseEntryEditTextFields({
  isIncome,
  state,
}: {
  isIncome: boolean;
  state: EditState;
}) {
  return (
    <>
      <TextField
        fullWidth
        label={isIncome ? "内容" : "タイトル"}
        error={Boolean(state.titleError)}
        helperText={state.titleError}
        onChange={(event) => {
          state.setTitle(event.target.value);
          state.setTitleError("");
        }}
        value={state.title}
      />
      <TextField
        fullWidth
        label="メモ"
        minRows={2}
        multiline
        onChange={(event) => state.setMemo(event.target.value)}
        value={state.memo}
      />
    </>
  );
}

/** 編集ダイアログのキャンセル・保存操作を表示する。 */
export function ExpenseEntryEditDialogActions({
  onClose,
  state,
}: {
  onClose: () => void;
  state: EditState;
}) {
  return (
    <DialogActions>
      <Button disabled={state.saving} onClick={onClose} type="button">
        キャンセル
      </Button>
      <Button
        disabled={state.saving || state.isDraftItemsLoading}
        onClick={() => void state.handleSave()}
        type="button"
        variant="contained"
      >
        保存
      </Button>
    </DialogActions>
  );
}
