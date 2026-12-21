import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
} from "@mui/material";
import type { Dispatch, SetStateAction } from "react";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import type { RuleForm } from "../hooks/useRecurringRuleDialog";
import { RECURRING_ENTRY_LABEL } from "../../../../lib/domain/recurringRules/recurringCopy";
import {
  RecurringRuleBasicFields,
  RecurringRuleExpenseFields,
  RecurringRuleFrequencyToggle,
  RecurringRuleKindToggle,
  RecurringRuleScheduleFields,
} from "./RecurringRuleDialogSections";

/** 定期定義の作成・編集フォームを表示する。 */
export function RecurringRuleDialog({
  open,
  editingId,
  form,
  setForm,
  categories,
  error,
  saving,
  formValid,
  onClose,
  onSave,
}: {
  open: boolean;
  editingId: Id<"recurringEntryRules"> | null;
  form: RuleForm;
  setForm: Dispatch<SetStateAction<RuleForm>>;
  categories: Doc<"categories">[] | undefined;
  error: string | null;
  saving: boolean;
  formValid: boolean;
  onClose: () => void;
  onSave: () => void;
}) {
  return (
    <Dialog fullWidth maxWidth="sm" onClose={onClose} open={open}>
      <DialogTitle>
        {editingId === null ? `${RECURRING_ENTRY_LABEL}を追加` : `${RECURRING_ENTRY_LABEL}を編集`}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error ? <Alert severity="error">{error}</Alert> : null}
          <RecurringRuleKindToggle kind={form.kind} setForm={setForm} />
          <RecurringRuleBasicFields form={form} setForm={setForm} />
          <RecurringRuleExpenseFields categories={categories} form={form} setForm={setForm} />
          <RecurringRuleFrequencyToggle frequency={form.frequency} setForm={setForm} />
          <RecurringRuleScheduleFields form={form} setForm={setForm} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>キャンセル</Button>
        <Button disabled={!formValid || saving} onClick={onSave} variant="contained">
          保存
        </Button>
      </DialogActions>
    </Dialog>
  );
}
