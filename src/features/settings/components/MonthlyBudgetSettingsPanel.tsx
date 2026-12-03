import { Stack } from "@mui/material";
import { useMonthlyBudgetForm } from "./useMonthlyBudgetForm";
import {
  MonthlyBudgetDescription,
  MonthlyBudgetEditableSection,
  MonthlyBudgetFeedbackSnackbar,
  MonthlyBudgetLoading,
} from "./MonthlyBudgetSettingsSections";

/** 月予算の設定（グループオーナーのみ変更可・全メンバーに進捗表示される）。 */
export function MonthlyBudgetSettingsPanel() {
  const {
    dirty,
    feedback,
    input,
    inputError,
    isOwner,
    isSaving,
    myGroup,
    parsed,
    save,
    setFeedback,
    setInput,
  } = useMonthlyBudgetForm();

  return (
    <Stack spacing={1.5}>
      <MonthlyBudgetDescription />
      {myGroup === undefined ? (
        <MonthlyBudgetLoading />
      ) : (
        <MonthlyBudgetEditableSection
          dirty={dirty}
          input={input}
          inputError={inputError}
          isOwner={isOwner}
          isSaving={isSaving}
          monthlyBudgetYen={myGroup?.monthlyBudgetYen}
          onInputChange={setInput}
          onSave={() => void save(parsed)}
        />
      )}
      <MonthlyBudgetFeedbackSnackbar feedback={feedback} onClose={() => setFeedback(null)} />
    </Stack>
  );
}
