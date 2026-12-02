import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";
import type { Dispatch, SetStateAction } from "react";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import type { EntryKind } from "../../../../lib/domain/common/entryKind";
import type { RecurringFrequency } from "../../../../lib/domain/recurringRules/recurringRule";
import type { RuleForm } from "../hooks/useRecurringRuleDialog";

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
      <DialogTitle>{editingId === null ? "定期定義を追加" : "定期定義を編集"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error ? <Alert severity="error">{error}</Alert> : null}
          <ToggleButtonGroup
            exclusive
            onChange={(_e, value: EntryKind | null) => {
              if (value) setForm((f) => ({ ...f, kind: value }));
            }}
            value={form.kind}
          >
            <ToggleButton value="expense">支出</ToggleButton>
            <ToggleButton value="income">収入</ToggleButton>
          </ToggleButtonGroup>
          <TextField
            label="項目名"
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            required
            value={form.title}
          />
          <TextField
            label="金額（円）"
            onChange={(e) => setForm((f) => ({ ...f, amountYen: e.target.value }))}
            required
            slotProps={{ htmlInput: { inputMode: "numeric", pattern: "[0-9]*" } }}
            value={form.amountYen}
          />
          {form.kind === "expense" ? (
            <FormControl required>
              <InputLabel id="recurring-rule-category-label">カテゴリ</InputLabel>
              <Select
                id="recurring-rule-category"
                label="カテゴリ"
                labelId="recurring-rule-category-label"
                onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}
                value={form.categoryId}
              >
                {(categories ?? []).map((category) => (
                  <MenuItem key={category._id} value={category._id}>
                    {category.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          ) : null}
          {form.kind === "expense" ? (
            <TextField
              label="店名（任意）"
              onChange={(e) => setForm((f) => ({ ...f, shopName: e.target.value }))}
              value={form.shopName}
            />
          ) : null}
          {form.kind === "expense" ? (
            <TextField
              label="メモ（任意）"
              onChange={(e) => setForm((f) => ({ ...f, memo: e.target.value }))}
              value={form.memo}
            />
          ) : null}
          <ToggleButtonGroup
            exclusive
            onChange={(_e, value: RecurringFrequency | null) => {
              if (value) setForm((f) => ({ ...f, frequency: value }));
            }}
            value={form.frequency}
          >
            <ToggleButton value="weekly">毎週</ToggleButton>
            <ToggleButton value="monthly">毎月</ToggleButton>
          </ToggleButtonGroup>
          {form.frequency === "weekly" ? (
            <FormControl required>
              <InputLabel id="recurring-rule-day-of-week-label">曜日</InputLabel>
              <Select
                id="recurring-rule-day-of-week"
                label="曜日"
                labelId="recurring-rule-day-of-week-label"
                onChange={(e) => setForm((f) => ({ ...f, dayOfWeek: Number(e.target.value) }))}
                value={form.dayOfWeek}
              >
                {["日", "月", "火", "水", "木", "金", "土"].map((label, index) => (
                  <MenuItem key={label} value={index}>
                    {label}曜日
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          ) : (
            <TextField
              helperText="月末を超える日付はその月の末日になります"
              label="日付（1〜31）"
              onChange={(e) => setForm((f) => ({ ...f, dayOfMonth: Number(e.target.value) }))}
              required
              slotProps={{ htmlInput: { inputMode: "numeric", min: 1, max: 31 } }}
              type="number"
              value={form.dayOfMonth}
            />
          )}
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
