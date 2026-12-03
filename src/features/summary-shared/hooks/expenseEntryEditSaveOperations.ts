import { api } from "../../../../convex/_generated/api";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import type { Id } from "../../../../convex/_generated/dataModel";
import { analyzeRegistrationAmounts } from "../../../../lib/domain/aiExpenseDrafts/draftAmountTaxJudgment";
import {
  getExpenseItemFieldErrorMessage,
  parseExpenseAmountString,
  validateExpenseTitle,
} from "../../../../lib/domain/expenseEntries/expenseEntryItem";
import type { EditableDraftItem } from "../components/ExpenseEntryDraftItemsEditor";
import type { ReceiptItem } from "../types/types";
import type { useExpenseEntryEditFormState } from "./useExpenseEntryEditFormState";

type EditFormState = ReturnType<typeof useExpenseEntryEditFormState>;
type EditSaveForm = Pick<EditFormState, "date" | "categoryId" | "memo" | "registrationMode">;
type HeaderValidationResult = { amountYen: number; title: string } | null;

type UpdateExpenseEntryMutation = (
  args: FunctionArgs<typeof api.expenseEntries.mutations.updateExpenseEntry>,
) => Promise<FunctionReturnType<typeof api.expenseEntries.mutations.updateExpenseEntry>>;
type UpdateReceiptMutation = (
  args: FunctionArgs<typeof api.receipts.crud.updateReceipt>,
) => Promise<FunctionReturnType<typeof api.receipts.crud.updateReceipt>>;
type UpdateRegisteredDraftMutation = (
  args: FunctionArgs<typeof api.aiExpenseDrafts.mutations.updateRegisteredDraft>,
) => Promise<FunctionReturnType<typeof api.aiExpenseDrafts.mutations.updateRegisteredDraft>>;

export type ExpenseEntryEditMutations = {
  updateExpenseEntry: UpdateExpenseEntryMutation;
  updateReceipt: UpdateReceiptMutation;
  updateRegisteredDraft: UpdateRegisteredDraftMutation;
};

/** 金額とタイトルを検証してフィールドエラーへ反映する。 */
export function validateExpenseEditHeader({
  amountYen,
  title,
  setError,
  setAmountError,
  setTitleError,
}: {
  amountYen: string;
  title: string;
  setError: (value: string) => void;
  setAmountError: (value: string) => void;
  setTitleError: (value: string) => void;
}): HeaderValidationResult {
  const amountResult = parseExpenseAmountString(amountYen);
  const titleResult = validateExpenseTitle(title);
  setError("");
  setAmountError(
    amountResult.success ? "" : getExpenseItemFieldErrorMessage("amountYen", amountResult.error),
  );
  setTitleError(
    titleResult.success ? "" : getExpenseItemFieldErrorMessage("title", titleResult.error),
  );
  if (!amountResult.success || !titleResult.success) {
    return null;
  }
  return { amountYen: amountResult.amountYen, title: titleResult.title };
}

/** 編集中のdraft明細を保存用payloadへ変換する。 */
export function buildSubmittedDraftItems(draftItems: EditableDraftItem[]) {
  return draftItems.map((item) => ({
    itemId: item.itemId,
    itemName: item.itemName.trim(),
    amountYen: Number(item.amountYen),
    categoryId: item.categoryId as Id<"categories">,
  }));
}

/** detailed登録のdraft明細が保存できない状態か判定する。 */
export function hasInvalidDetailedDraftItems({
  receipt,
  registrationMode,
  parsedAmount,
  draftItems,
  submittedItems,
}: {
  receipt: ReceiptItem;
  registrationMode: EditFormState["registrationMode"];
  parsedAmount: number;
  draftItems: EditableDraftItem[];
  submittedItems: ReturnType<typeof buildSubmittedDraftItems>;
}) {
  return (
    receipt.aiExpenseDraftId &&
    registrationMode === "detailed" &&
    (submittedItems.some((item) => !item.itemName || !item.categoryId) ||
      analyzeRegistrationAmounts(
        parsedAmount,
        submittedItems.map((item, index) => ({ ...item, lineType: draftItems[index].lineType })),
      ).invalidItems.some(Boolean))
  );
}

/** expenseEntryレコードを種別に応じて更新する。 */
async function saveExpenseEntryRecord({
  mutations,
  form,
  receipt: target,
  parsedAmount,
  title: savedTitle,
  submittedItems,
}: {
  mutations: ExpenseEntryEditMutations;
  form: EditSaveForm;
  receipt: ReceiptItem;
  parsedAmount: number;
  title: string;
  submittedItems: ReturnType<typeof buildSubmittedDraftItems>;
}) {
  if (target.aiExpenseDraftId && target.type !== "income") {
    await mutations.updateRegisteredDraft({
      draftId: target.aiExpenseDraftId as Id<"aiExpenseDrafts">,
      date: form.date,
      amountYen: parsedAmount,
      categoryId: form.categoryId as Id<"categories">,
      shopName: savedTitle,
      memo: form.memo.trim(),
      registrationMode: form.registrationMode,
      items: form.registrationMode === "detailed" ? submittedItems : undefined,
    });
  } else if (target.type === "income") {
    await mutations.updateExpenseEntry({
      expenseEntryId: target._id as Id<"expenseEntries">,
      date: form.date,
      amountYen: parsedAmount,
      title: savedTitle,
      memo: form.memo.trim() || undefined,
    });
  } else {
    await mutations.updateExpenseEntry({
      expenseEntryId: target._id as Id<"expenseEntries">,
      date: form.date,
      amountYen: parsedAmount,
      categoryId: form.categoryId as Id<"categories">,
      title: savedTitle,
      memo: form.memo.trim() || undefined,
    });
  }
}

/** receiptレコードを種別に応じて更新する。 */
async function saveReceiptRecord({
  mutations,
  form,
  receipt: target,
  parsedAmount,
  title: savedTitle,
}: {
  mutations: ExpenseEntryEditMutations;
  form: EditSaveForm;
  receipt: ReceiptItem;
  parsedAmount: number;
  title: string;
}) {
  if (target.type === "income") {
    await mutations.updateReceipt({
      receiptId: target._id as Id<"receipts">,
      date: form.date,
      amountYen: parsedAmount,
      bankName: savedTitle,
      memo: form.memo.trim() || undefined,
    });
  } else {
    await mutations.updateReceipt({
      receiptId: target._id as Id<"receipts">,
      date: form.date,
      amountYen: parsedAmount,
      categoryId: form.categoryId as Id<"categories">,
      shopName: savedTitle,
      memo: form.memo.trim() || undefined,
    });
  }
}

/** レシート種別に応じて既存レコードを更新する。 */
export async function saveReceiptEdit({
  mutations,
  form,
  receipt,
  parsedAmount,
  title: savedTitle,
  submittedItems,
}: {
  mutations: ExpenseEntryEditMutations;
  form: EditSaveForm;
  receipt: ReceiptItem | null;
  parsedAmount: number;
  title: string;
  submittedItems: ReturnType<typeof buildSubmittedDraftItems>;
}) {
  if (!receipt) {
    return;
  }
  if (receipt.recordType === "expenseEntry") {
    await saveExpenseEntryRecord({
      mutations,
      form,
      receipt,
      parsedAmount,
      title: savedTitle,
      submittedItems,
    });
    return;
  }
  await saveReceiptRecord({ mutations, form, receipt, parsedAmount, title: savedTitle });
}
