import { api } from "../../../../convex/_generated/api";
import type { SaveFeedbackSeverity } from "../../ui";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { validateMonthlyBudgetYen } from "../../../../lib/domain/groups/monthlyBudget";
import { getConvexErrorMessage } from "../../auth";

type BudgetFeedback = {
  message: string;
  severity: SaveFeedbackSeverity;
};

/** 月予算の入力・検証・dirty判定を管理する。 */
function useMonthlyBudgetInput(myGroup: ReturnType<typeof useMonthlyBudgetGroup>) {
  const [input, setInput] = useState("");
  const [prevMyGroup, setPrevMyGroup] = useState<typeof myGroup>(undefined);
  if (prevMyGroup !== myGroup) {
    setPrevMyGroup(myGroup);
    setInput(myGroup?.monthlyBudgetYen != null ? String(myGroup.monthlyBudgetYen) : "");
  }

  const parsed = input.trim() === "" ? null : Number(input);
  const inputError = !validateMonthlyBudgetYen(parsed).success;
  const dirty = parsed !== (myGroup?.monthlyBudgetYen ?? null);
  return { dirty, input, inputError, parsed, setInput };
}

/** 自分のグループ予算情報を取得する。 */
function useMonthlyBudgetGroup() {
  return useQuery(api.groups.queries.getMyGroup);
}

/** 月予算の保存処理と結果通知を管理する。 */
function useMonthlyBudgetSave() {
  const setMonthlyBudget = useMutation(api.groups.mutations.setMonthlyBudget);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<BudgetFeedback | null>(null);

  const save = async (amountYen: number | null) => {
    setIsSaving(true);
    try {
      await setMonthlyBudget({ monthlyBudgetYen: amountYen });
      setFeedback({
        message: amountYen === null ? "月予算を解除しました" : "月予算を保存しました",
        severity: "success",
      });
    } catch (error) {
      setFeedback({
        message: getConvexErrorMessage(error, "月予算の保存に失敗しました"),
        severity: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };
  return { feedback, isSaving, save, setFeedback };
}

/** 月予算の取得・入力・保存状態を組み立てる。 */
export function useMonthlyBudgetForm() {
  const myGroup = useMonthlyBudgetGroup();
  const inputState = useMonthlyBudgetInput(myGroup);
  const saveState = useMonthlyBudgetSave();
  const isOwner = myGroup?.role === "owner";
  return { ...inputState, ...saveState, isOwner, myGroup };
}
