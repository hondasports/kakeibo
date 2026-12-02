import { Dialog, DialogContent, DialogTitle, Stack } from "@mui/material";
import type { Id } from "../../../../convex/_generated/dataModel";
import { ENTRY_KIND_LABELS } from "../../../../lib/domain/common/entryKind";
import type { ReceiptItem } from "../types/types";
import { useExpenseEntryEditDialogState } from "../hooks/useExpenseEntryEditDialogState";
import {
  ExpenseEntryDraftRegistrationSection,
  ExpenseEntryEditBasicFields,
  ExpenseEntryEditCategoryField,
  ExpenseEntryEditDialogActions,
  ExpenseEntryEditError,
  ExpenseEntryEditTextFields,
} from "./ExpenseEntryEditDialogSections";
import { DraftItemsLoader, type CategoryOption } from "./ExpenseEntryDraftItemsEditor";

export function getEditableReceiptTitle(receipt: ReceiptItem): string {
  if (receipt.type === "income") {
    return receipt.bankName ?? "";
  }
  if (receipt.recordType === "expenseEntry") {
    if (receipt.aiExpenseDraftId) {
      return receipt.receiptShopName ?? receipt.shopName ?? "";
    }
    return receipt.itemName ?? receipt.shopName ?? "";
  }
  return receipt.receiptShopName ?? receipt.shopName ?? "";
}

/** 支出・収入レコードの編集ダイアログを組み立てる。 */
export function ExpenseEntryEditDialog({
  categories,
  open,
  receipt,
  onClose,
  onSaved,
}: {
  categories: CategoryOption[];
  open: boolean;
  receipt: ReceiptItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const state = useExpenseEntryEditDialogState({ receipt, onClose, onSaved });
  const entryLabel = ENTRY_KIND_LABELS[receipt?.type ?? "expense"];
  const isIncome = receipt?.type === "income";

  return (
    <Dialog fullWidth maxWidth="sm" onClose={onClose} open={open}>
      {receipt?.aiExpenseDraftId ? (
        <DraftItemsLoader
          draftId={receipt.aiExpenseDraftId as Id<"aiExpenseDrafts">}
          setDraftItems={state.setDraftItems}
          setDraftItemsLoading={state.setDraftItemsLoading}
        />
      ) : null}
      <DialogTitle>{entryLabel}を編集</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <ExpenseEntryEditError error={state.error} />
          <ExpenseEntryEditBasicFields state={state} />
          <ExpenseEntryDraftRegistrationSection
            categories={categories}
            isIncome={isIncome}
            receipt={receipt}
            state={state}
          />
          <ExpenseEntryEditCategoryField
            categories={categories}
            isIncome={isIncome}
            state={state}
          />
          <ExpenseEntryEditTextFields isIncome={isIncome} state={state} />
        </Stack>
      </DialogContent>
      <ExpenseEntryEditDialogActions onClose={onClose} state={state} />
    </Dialog>
  );
}
