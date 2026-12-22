import { api } from "../../../../convex/_generated/api";
import type { SaveFeedbackSeverity } from "../../ui/feedback";
import { validateMonthlyIncome } from "../../../../lib/domain/users/rules";
import { formatYen } from "../../../../lib/domain/common/currency";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";

type Feedback = {
  message: string;
  severity: SaveFeedbackSeverity;
} | null;

/** 月収入入力を数値と入力エラーへ変換する。 */
function parseMonthlyIncomeInput(incomeText: string) {
  const trimmed = incomeText.trim();
  const parsed = trimmed === "" ? undefined : Number(trimmed);
  return {
    inputError:
      trimmed !== "" && (!Number.isFinite(parsed) || !validateMonthlyIncome(parsed).success),
    parsed,
  };
}

/** 月収入設定の入力・保存状態を管理する。 */
export function useMonthlyIncomeSettings() {
  const userProfile = useQuery(api.users.queries.getUserProfile);
  const updateMonthlyIncome = useMutation(api.users.mutations.updateMonthlyIncome);
  const [incomeText, setIncomeText] = useState("");
  const [savedIncome, setSavedIncome] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const [prevUserProfile, setPrevUserProfile] = useState<typeof userProfile>(undefined);
  if (prevUserProfile !== userProfile) {
    setPrevUserProfile(userProfile);
    if (userProfile) {
      setSavedIncome(userProfile.monthlyIncome);
      setIncomeText(userProfile.monthlyIncome === null ? "" : String(userProfile.monthlyIncome));
    }
  }

  const { inputError, parsed } = parseMonthlyIncomeInput(incomeText);
  const isDirty = (parsed ?? null) !== savedIncome;

  const handleSave = async () => {
    if (inputError) return;
    setIsSaving(true);
    try {
      await updateMonthlyIncome(parsed === undefined ? {} : { monthlyIncome: parsed });
      setSavedIncome(parsed ?? null);
      setFeedback({
        message:
          parsed === undefined
            ? "月収入の設定を解除しました"
            : `月収入を${formatYen(parsed)}に設定しました`,
        severity: "success",
      });
    } catch {
      setFeedback({ message: "月収入を保存できませんでした", severity: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  return {
    feedback,
    handleSave,
    incomeText,
    inputError,
    isDirty,
    isSaving,
    savedIncome,
    setFeedback,
    setIncomeText,
    userProfile,
  };
}
