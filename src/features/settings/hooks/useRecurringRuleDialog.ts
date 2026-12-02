import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import type { EntryKind } from "../../../../lib/domain/common/entryKind";
import {
  validateRecurringRuleInput,
  type RecurringFrequency,
} from "../../../../lib/domain/recurringRules/recurringRule";

export type RuleForm = {
  kind: EntryKind;
  title: string;
  amountYen: string;
  categoryId: string;
  shopName: string;
  memo: string;
  frequency: RecurringFrequency;
  dayOfWeek: number;
  dayOfMonth: number;
};

const emptyForm: RuleForm = {
  kind: "expense",
  title: "",
  amountYen: "",
  categoryId: "",
  shopName: "",
  memo: "",
  frequency: "monthly",
  dayOfWeek: 1,
  dayOfMonth: 1,
};

/** 保存済み定期定義をフォーム値へ変換する。 */
function toForm(rule: Doc<"recurringEntryRules">): RuleForm {
  return {
    kind: rule.kind,
    title: rule.title,
    amountYen: String(rule.amountYen),
    categoryId: rule.categoryId ?? "",
    shopName: rule.shopName ?? "",
    memo: rule.memo ?? "",
    frequency: rule.frequency,
    dayOfWeek: rule.dayOfWeek ?? 1,
    dayOfMonth: rule.dayOfMonth ?? 1,
  };
}

/** 定期定義ダイアログのフォーム状態と保存操作を管理する。 */
export function useRecurringRuleDialog() {
  const createRule = useMutation(api.recurringRules.index.createRecurringRule);
  const updateRule = useMutation(api.recurringRules.index.updateRecurringRule);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<Id<"recurringEntryRules"> | null>(null);
  const [form, setForm] = useState<RuleForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setError(null);
    setDialogOpen(true);
  };
  const openEdit = (rule: Doc<"recurringEntryRules">) => {
    setEditingId(rule._id);
    setForm(toForm(rule));
    setError(null);
    setDialogOpen(true);
  };
  const closeDialog = () => setDialogOpen(false);

  const amountYen = Number(form.amountYen);
  const formValid = validateRecurringRuleInput({
    kind: form.kind,
    title: form.title,
    amountYen,
    categoryId: form.kind === "expense" ? form.categoryId || undefined : undefined,
    frequency: form.frequency,
    dayOfWeek: form.frequency === "weekly" ? form.dayOfWeek : undefined,
    dayOfMonth: form.frequency === "monthly" ? form.dayOfMonth : undefined,
  }).success;

  const handleSave = async () => {
    if (!formValid) return;
    setSaving(true);
    setError(null);
    const args = {
      kind: form.kind,
      title: form.title,
      amountYen,
      categoryId:
        form.kind === "expense" && form.categoryId
          ? (form.categoryId as Id<"categories">)
          : undefined,
      shopName: form.shopName.trim() ? form.shopName.trim() : undefined,
      memo: form.memo.trim() ? form.memo.trim() : undefined,
      frequency: form.frequency,
      dayOfWeek: form.frequency === "weekly" ? form.dayOfWeek : undefined,
      dayOfMonth: form.frequency === "monthly" ? form.dayOfMonth : undefined,
    };
    try {
      if (editingId === null) {
        await createRule(args);
      } else {
        await updateRule({ ruleId: editingId, ...args });
      }
      setDialogOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存に失敗しました");
    } finally {
      setSaving(false);
    }
  };

  return {
    dialogOpen,
    editingId,
    form,
    setForm,
    error,
    saving,
    formValid,
    openCreate,
    openEdit,
    closeDialog,
    handleSave,
  };
}
