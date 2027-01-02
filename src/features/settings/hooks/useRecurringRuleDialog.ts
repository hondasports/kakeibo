import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import type { EntryKind } from "../../../../lib/domain/common/entryKind";
import {
  validateRecurringRuleInput,
  type RecurringFrequency,
} from "../../../../lib/domain/recurringRules/recurringRule";
import { getConvexErrorMessage } from "../../auth";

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

type RecurringRuleMutations = {
  createRule: ReturnType<typeof useMutation<typeof api.recurringRules.index.createRecurringRule>>;
  updateRule: ReturnType<typeof useMutation<typeof api.recurringRules.index.updateRecurringRule>>;
};

/** 定期定義dialogの開閉・編集対象・入力・保存状態を保持する。 */
function useRecurringRuleDialogState() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<Id<"recurringEntryRules"> | null>(null);
  const [form, setForm] = useState<RuleForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  return {
    dialogOpen,
    editingId,
    error,
    form,
    saving,
    setDialogOpen,
    setEditingId,
    setError,
    setForm,
    setSaving,
  };
}

/** 新規作成用・編集用にdialogを開く操作を組み立てる。 */
function useRecurringRuleDialogOpeners({
  setDialogOpen,
  setEditingId,
  setError,
  setForm,
}: Pick<
  ReturnType<typeof useRecurringRuleDialogState>,
  "setDialogOpen" | "setEditingId" | "setError" | "setForm"
>) {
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
  return { openCreate, openEdit };
}

/** 現在フォームの定期定義入力を検証する。 */
function validateRecurringRuleForm(form: RuleForm, amountYen: number) {
  return validateRecurringRuleInput({
    kind: form.kind,
    title: form.title,
    amountYen,
    categoryId: form.kind === "expense" ? form.categoryId || undefined : undefined,
    frequency: form.frequency,
    dayOfWeek: form.frequency === "weekly" ? form.dayOfWeek : undefined,
    dayOfMonth: form.frequency === "monthly" ? form.dayOfMonth : undefined,
  }).success;
}

/** フォーム値をConvexの定期定義保存引数へ変換する。 */
function buildRecurringRuleMutationArgs(form: RuleForm, amountYen: number) {
  return {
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
}

/** 検証済みの定期定義を作成または更新する。 */
function useRecurringRuleSave({
  editingId,
  form,
  formValid,
  mutations,
  setDialogOpen,
  setError,
  setSaving,
}: {
  editingId: Id<"recurringEntryRules"> | null;
  form: RuleForm;
  formValid: boolean;
  mutations: RecurringRuleMutations;
  setDialogOpen: (open: boolean) => void;
  setError: (error: string | null) => void;
  setSaving: (saving: boolean) => void;
}) {
  return async () => {
    if (!formValid) return;
    setSaving(true);
    setError(null);
    const args = buildRecurringRuleMutationArgs(form, Number(form.amountYen));
    try {
      if (editingId === null) {
        await mutations.createRule(args);
      } else {
        await mutations.updateRule({ ruleId: editingId, ...args });
      }
      setDialogOpen(false);
    } catch (cause) {
      setError(getConvexErrorMessage(cause, "保存に失敗しました"));
    } finally {
      setSaving(false);
    }
  };
}

/** 定期定義ダイアログのフォーム状態と保存操作を管理する。 */
export function useRecurringRuleDialog() {
  const mutations = {
    createRule: useMutation(api.recurringRules.index.createRecurringRule),
    updateRule: useMutation(api.recurringRules.index.updateRecurringRule),
  };
  const state = useRecurringRuleDialogState();
  const openers = useRecurringRuleDialogOpeners(state);
  const closeDialog = () => state.setDialogOpen(false);
  const amountYen = Number(state.form.amountYen);
  const formValid = validateRecurringRuleForm(state.form, amountYen);
  const handleSave = useRecurringRuleSave({
    editingId: state.editingId,
    form: state.form,
    formValid,
    mutations,
    setDialogOpen: state.setDialogOpen,
    setError: state.setError,
    setSaving: state.setSaving,
  });

  return {
    dialogOpen: state.dialogOpen,
    editingId: state.editingId,
    form: state.form,
    setForm: state.setForm,
    error: state.error,
    saving: state.saving,
    formValid,
    ...openers,
    closeDialog,
    handleSave,
  };
}
