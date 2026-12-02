import { getDraftItemWindowErrorMessage } from "../../receipt-review/utils/draftItemWindowError";
import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { analyzeRegistrationAmounts } from "../../../../lib/domain/aiExpenseDrafts/draftAmountTaxJudgment";
import {
  getExpenseItemFieldErrorMessage,
  parseExpenseAmountString,
  validateExpenseTitle,
} from "../../../../lib/domain/expenseEntries/expenseEntryItem";
import type { AiExpenseRegistrationMode } from "../../../../lib/domain/aiExpenseDrafts/receiptDataContract";
import type { ReceiptItem } from "../types/types";
import { getEditableReceiptTitle } from "../components/ExpenseEntryEditDialog";
import type { EditableDraftItem } from "../components/ExpenseEntryDraftItemsEditor";

type HeaderValidationResult = { amountYen: number; title: string } | null;

/** 金額とタイトルを検証してフィールドエラーへ反映する。 */
function validateExpenseEditHeader({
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
function buildSubmittedDraftItems(draftItems: EditableDraftItem[]) {
  return draftItems.map((item) => ({
    itemId: item.itemId,
    itemName: item.itemName.trim(),
    amountYen: Number(item.amountYen),
    categoryId: item.categoryId as Id<"categories">,
  }));
}

/** detailed登録のdraft明細が保存できない状態か判定する。 */
function hasInvalidDetailedDraftItems({
  receipt,
  registrationMode,
  parsedAmount,
  draftItems,
  submittedItems,
}: {
  receipt: ReceiptItem;
  registrationMode: AiExpenseRegistrationMode;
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

export function useExpenseEntryEditDialogState({
  receipt,
  onClose,
  onSaved,
}: {
  receipt: ReceiptItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const updateExpenseEntry = useMutation(api.expenseEntries.mutations.updateExpenseEntry);
  const updateReceipt = useMutation(api.receipts.crud.updateReceipt);
  const updateRegisteredDraft = useMutation(api.aiExpenseDrafts.mutations.updateRegisteredDraft);
  const [date, setDate] = useState("");
  const [amountYen, setAmountYen] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [title, setTitle] = useState("");
  const [memo, setMemo] = useState("");
  const [registrationMode, setRegistrationMode] = useState<AiExpenseRegistrationMode>("detailed");
  const [draftItems, setDraftItems] = useState<EditableDraftItem[]>([]);
  const [draftItemsLoading, setDraftItemsLoading] = useState(false);
  const [error, setError] = useState("");
  const [amountError, setAmountError] = useState("");
  const [titleError, setTitleError] = useState("");
  const [saving, setSaving] = useState(false);

  const [prevReceipt, setPrevReceipt] = useState<ReceiptItem | null>(null);
  if (prevReceipt !== receipt) {
    setPrevReceipt(receipt);
    if (receipt) {
      setDate(receipt.date);
      setAmountYen(
        String(
          receipt.aiExpenseDraftId
            ? (receipt.receiptTotalAmountYen ?? receipt.amountYen)
            : receipt.amountYen,
        ),
      );
      setCategoryId(receipt.categoryId);
      setTitle(getEditableReceiptTitle(receipt));
      setMemo(receipt.memo ?? "");
      setRegistrationMode(receipt.registrationMode ?? "detailed");
      setDraftItems([]);
      setDraftItemsLoading(Boolean(receipt.aiExpenseDraftId));
      setError("");
      setAmountError("");
      setTitleError("");
    }
  }

  /** expenseEntryレコードを種別に応じて更新する。 */
  const saveExpenseEntryRecord = async ({
    receipt: target,
    parsedAmount,
    title: savedTitle,
    submittedItems,
  }: {
    receipt: ReceiptItem;
    parsedAmount: number;
    title: string;
    submittedItems: ReturnType<typeof buildSubmittedDraftItems>;
  }) => {
    if (target.aiExpenseDraftId && target.type !== "income") {
      await updateRegisteredDraft({
        draftId: target.aiExpenseDraftId as Id<"aiExpenseDrafts">,
        date,
        amountYen: parsedAmount,
        categoryId: categoryId as Id<"categories">,
        shopName: savedTitle,
        memo: memo.trim(),
        registrationMode,
        items: registrationMode === "detailed" ? submittedItems : undefined,
      });
    } else if (target.type === "income") {
      await updateExpenseEntry({
        expenseEntryId: target._id as Id<"expenseEntries">,
        date,
        amountYen: parsedAmount,
        title: savedTitle,
        memo: memo.trim() || undefined,
      });
    } else {
      await updateExpenseEntry({
        expenseEntryId: target._id as Id<"expenseEntries">,
        date,
        amountYen: parsedAmount,
        categoryId: categoryId as Id<"categories">,
        title: savedTitle,
        memo: memo.trim() || undefined,
      });
    }
  };

  /** receiptレコードを種別に応じて更新する。 */
  const saveReceiptRecord = async ({
    receipt: target,
    parsedAmount,
    title: savedTitle,
  }: {
    receipt: ReceiptItem;
    parsedAmount: number;
    title: string;
  }) => {
    if (target.type === "income") {
      await updateReceipt({
        receiptId: target._id as Id<"receipts">,
        date,
        amountYen: parsedAmount,
        bankName: savedTitle,
        memo: memo.trim() || undefined,
      });
    } else {
      await updateReceipt({
        receiptId: target._id as Id<"receipts">,
        date,
        amountYen: parsedAmount,
        categoryId: categoryId as Id<"categories">,
        shopName: savedTitle,
        memo: memo.trim() || undefined,
      });
    }
  };

  /** レシート種別に応じて既存レコードを更新する。 */
  const saveReceiptEdit = async ({
    parsedAmount,
    title: savedTitle,
    submittedItems,
  }: {
    parsedAmount: number;
    title: string;
    submittedItems: ReturnType<typeof buildSubmittedDraftItems>;
  }) => {
    if (!receipt) {
      return;
    }
    if (receipt.recordType === "expenseEntry") {
      await saveExpenseEntryRecord({ receipt, parsedAmount, title: savedTitle, submittedItems });
      return;
    }
    await saveReceiptRecord({ receipt, parsedAmount, title: savedTitle });
  };

  const handleSave = async () => {
    if (!receipt) {
      return;
    }
    if (receipt.aiExpenseDraftId && registrationMode === "detailed" && draftItemsLoading) {
      return;
    }
    const header = validateExpenseEditHeader({
      amountYen,
      title,
      setError,
      setAmountError,
      setTitleError,
    });
    if (!header) {
      return;
    }
    const parsedAmount = header.amountYen;
    if (!date.trim()) {
      setError("日付を入力してください。");
      return;
    }
    const submittedItems = buildSubmittedDraftItems(draftItems);
    if (
      hasInvalidDetailedDraftItems({
        receipt,
        registrationMode,
        parsedAmount,
        draftItems,
        submittedItems,
      })
    ) {
      setError("明細名、明細金額、カテゴリを確認してください。");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await saveReceiptEdit({
        parsedAmount,
        title: header.title,
        submittedItems,
      });
      onSaved();
      onClose();
    } catch (error) {
      setError(
        getDraftItemWindowErrorMessage(error) ??
          "保存に失敗しました。入力内容を確認して再度お試しください。",
      );
    } finally {
      setSaving(false);
    }
  };

  const isDraftItemsLoading = Boolean(
    receipt?.aiExpenseDraftId && registrationMode === "detailed" && draftItemsLoading,
  );

  return {
    date,
    setDate,
    amountYen,
    setAmountYen,
    categoryId,
    setCategoryId,
    title,
    setTitle,
    memo,
    setMemo,
    registrationMode,
    setRegistrationMode,
    draftItems,
    setDraftItems,
    draftItemsLoading,
    setDraftItemsLoading,
    error,
    amountError,
    setAmountError,
    titleError,
    setTitleError,
    saving,
    handleSave,
    isDraftItemsLoading,
  };
}
