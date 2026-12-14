import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  getExpenseItemFieldErrorMessage,
  parseExpenseAmountString,
} from "../../../../lib/domain/expenseEntries/expenseEntryItem";

export type FirstEntryCategory = {
  _id: Id<"categories">;
  name: string;
};

export type FirstEntrySaved = { date: string; amountYen: number };

type SubmitStatus = "idle" | "submitting" | "error";

/** 全角数字を半角にし、前後の空白を除く。IMEのまま打った金額も受け付けるため。 */
function normalizeAmountInput(value: string): string {
  return value
    .replace(/[０-９]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
    .trim();
}

/**
 * 最初の1件（支出1件）を保存する。
 * お店が空なら、サーバーが必須とする項目名には選んだ種類の名前を使う。
 */
export function useFirstEntrySubmit({ onSaved }: { onSaved: (saved: FirstEntrySaved) => void }) {
  const createExpenseEntries = useMutation(api.expenseEntries.mutations.createExpenseEntries);
  const [status, setStatus] = useState<SubmitStatus>("idle");
  const [amountError, setAmountError] = useState("");

  const submit = async ({
    amount,
    category,
    date,
    shopName,
  }: {
    amount: string;
    category: FirstEntryCategory;
    date: string;
    shopName: string;
  }): Promise<FirstEntrySaved | null> => {
    const parsed = parseExpenseAmountString(normalizeAmountInput(amount));
    if (!parsed.success) {
      setStatus((current) => (current === "error" ? "idle" : current));
      setAmountError(getExpenseItemFieldErrorMessage("amountYen", parsed.error));
      return null;
    }
    setAmountError("");
    setStatus("submitting");
    const trimmedShopName = shopName.trim();
    try {
      await createExpenseEntries({
        date,
        shopName: trimmedShopName || undefined,
        items: [
          {
            categoryId: category._id,
            amountYen: parsed.amountYen,
            title: trimmedShopName || category.name,
          },
        ],
      });
    } catch (caughtError) {
      console.error("最初の1件の保存に失敗:", caughtError);
      setStatus("error");
      return null;
    }
    setStatus("idle");
    const saved = { date, amountYen: parsed.amountYen };
    onSaved(saved);
    return saved;
  };

  return {
    amountError,
    clearAmountError: () => setAmountError(""),
    clearSubmitError: () => setStatus((current) => (current === "error" ? "idle" : current)),
    isSubmitting: status === "submitting",
    hasSubmitError: status === "error",
    submit,
  };
}
