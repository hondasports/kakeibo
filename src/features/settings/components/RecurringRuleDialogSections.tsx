import {
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";
import type { Dispatch, SetStateAction } from "react";
import type { Doc } from "../../../../convex/_generated/dataModel";
import type { EntryKind } from "../../../../lib/domain/common/entryKind";
import type { RecurringFrequency } from "../../../../lib/domain/recurringRules/recurringRule";
import type { RuleForm } from "../hooks/useRecurringRuleDialog";
import { WEEKDAY_LABELS } from "../../../utils/date";

type FormSetter = Dispatch<SetStateAction<RuleForm>>;

/** 支出・収入の種別を選択する。 */
export function RecurringRuleKindToggle({
  kind,
  setForm,
}: {
  kind: EntryKind;
  setForm: FormSetter;
}) {
  return (
    <ToggleButtonGroup
      exclusive
      onChange={(_e, value: EntryKind | null) => {
        if (value) setForm((f) => ({ ...f, kind: value }));
      }}
      value={kind}
    >
      <ToggleButton value="expense">支出</ToggleButton>
      <ToggleButton value="income">収入</ToggleButton>
    </ToggleButtonGroup>
  );
}

/** 項目名と金額の入力欄を表示する。 */
export function RecurringRuleBasicFields({
  form,
  setForm,
}: {
  form: RuleForm;
  setForm: FormSetter;
}) {
  return (
    <>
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
    </>
  );
}

/** 支出専用のカテゴリ・店名・メモ欄を表示する。 */
export function RecurringRuleExpenseFields({
  categories,
  form,
  setForm,
}: {
  categories: Doc<"categories">[] | undefined;
  form: RuleForm;
  setForm: FormSetter;
}) {
  if (form.kind !== "expense") return null;
  return (
    <>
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
      <TextField
        label="店名（任意）"
        onChange={(e) => setForm((f) => ({ ...f, shopName: e.target.value }))}
        value={form.shopName}
      />
      <TextField
        label="メモ（任意）"
        onChange={(e) => setForm((f) => ({ ...f, memo: e.target.value }))}
        value={form.memo}
      />
    </>
  );
}

/** 毎週・毎月の頻度を選択する。 */
export function RecurringRuleFrequencyToggle({
  frequency,
  setForm,
}: {
  frequency: RecurringFrequency;
  setForm: FormSetter;
}) {
  return (
    <ToggleButtonGroup
      exclusive
      onChange={(_e, value: RecurringFrequency | null) => {
        if (value) setForm((f) => ({ ...f, frequency: value }));
      }}
      value={frequency}
    >
      <ToggleButton value="weekly">毎週</ToggleButton>
      <ToggleButton value="monthly">毎月</ToggleButton>
    </ToggleButtonGroup>
  );
}

/** 毎週実行する曜日を選択する。 */
function RecurringRuleWeeklyDaySelect({
  dayOfWeek,
  setForm,
}: {
  dayOfWeek: number;
  setForm: FormSetter;
}) {
  return (
    <FormControl required>
      <InputLabel id="recurring-rule-day-of-week-label">曜日</InputLabel>
      <Select
        id="recurring-rule-day-of-week"
        label="曜日"
        labelId="recurring-rule-day-of-week-label"
        onChange={(e) => setForm((f) => ({ ...f, dayOfWeek: Number(e.target.value) }))}
        value={dayOfWeek}
      >
        {WEEKDAY_LABELS.map((label, index) => (
          <MenuItem key={label} value={index}>
            {label}曜日
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

/** 頻度に応じた曜日または日付の入力を表示する。 */
export function RecurringRuleScheduleFields({
  form,
  setForm,
}: {
  form: RuleForm;
  setForm: FormSetter;
}) {
  if (form.frequency === "weekly") {
    return <RecurringRuleWeeklyDaySelect dayOfWeek={form.dayOfWeek} setForm={setForm} />;
  }
  return (
    <TextField
      helperText="月末を超える日付はその月の末日になります"
      label="日付（1〜31）"
      onChange={(e) => setForm((f) => ({ ...f, dayOfMonth: Number(e.target.value) }))}
      required
      slotProps={{ htmlInput: { inputMode: "numeric", min: 1, max: 31 } }}
      type="number"
      value={form.dayOfMonth}
    />
  );
}
