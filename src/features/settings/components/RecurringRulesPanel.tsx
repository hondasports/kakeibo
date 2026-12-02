import { Button, Stack, Typography } from "@mui/material";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Doc } from "../../../../convex/_generated/dataModel";
import { useRecurringRuleDialog } from "../hooks/useRecurringRuleDialog";
import { RecurringRuleDialog } from "./RecurringRuleDialog";
import { RecurringRuleList } from "./RecurringRuleList";

/** 定期定義の一覧・追加編集ダイアログ・停止再開操作を組み立てる。 */
export function RecurringRulesPanel() {
  const rules = useQuery(api.recurringRules.index.listRecurringRules);
  const categories = useQuery(api.categories.queries.listActive);
  const setActive = useMutation(api.recurringRules.index.setRecurringRuleActive);
  const dialog = useRecurringRuleDialog();

  const toggleActive = (rule: Doc<"recurringEntryRules">) => {
    void setActive({ ruleId: rule._id, active: !rule.active });
  };

  return (
    <Stack spacing={1.5}>
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: "center", justifyContent: "space-between" }}
      >
        <Typography component="h2" variant="h5">
          定期定義
        </Typography>
        <Button onClick={dialog.openCreate} size="small" variant="outlined">
          追加
        </Button>
      </Stack>
      <Typography color="text.secondary" variant="body2">
        家賃や光熱費など、毎週・毎月くり返し発生する支出・収入を登録しておくと、期日が来たとき入力画面からワンタップで記録できます。
      </Typography>
      <RecurringRuleList rules={rules} onEdit={dialog.openEdit} onToggleActive={toggleActive} />
      <RecurringRuleDialog
        open={dialog.dialogOpen}
        editingId={dialog.editingId}
        form={dialog.form}
        setForm={dialog.setForm}
        categories={categories}
        error={dialog.error}
        saving={dialog.saving}
        formValid={dialog.formValid}
        onClose={dialog.closeDialog}
        onSave={() => void dialog.handleSave()}
      />
    </Stack>
  );
}
