import { api } from "../../../../convex/_generated/api";
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { MAX_SAVED_SEARCH_NAME_LENGTH } from "../../../../lib/domain/savedExpenseSearches/savedExpenseSearch";
import { getConvexErrorMessage } from "../../auth";
import { hasSearchCondition } from "../lib/searchFilterLabels";
import { expenseSearchFormToSearchParams, type ExpenseSearchFormState } from "../lib/searchParams";

export type SavedSearchEntry = { id: string; name?: string; query: string };

function readEntries(value: unknown): { saved: SavedSearchEntry[]; recent: SavedSearchEntry[] } {
  if (typeof value !== "object" || value === null) return { saved: [], recent: [] };
  const { saved, recent } = value as { saved?: unknown; recent?: unknown };
  return {
    saved: Array.isArray(saved) ? (saved as SavedSearchEntry[]) : [],
    recent: Array.isArray(recent) ? (recent as SavedSearchEntry[]) : [],
  };
}

/** 保存済み・最近の検索条件と保存/削除操作を管理する。 */
export function useSavedExpenseSearchesController({
  applied,
  isValid,
  onApply,
}: {
  applied: ExpenseSearchFormState;
  isValid: boolean;
  onApply: (query: string) => void;
}) {
  const listQuery = useQuery(api.savedExpenseSearches.queries.listSavedExpenseSearches);
  const { saved, recent } = readEntries(listQuery);
  const saveSearch = useMutation(api.savedExpenseSearches.mutations.saveExpenseSearch);
  const deleteSearch = useMutation(api.savedExpenseSearches.mutations.deleteSavedExpenseSearch);

  // 表示名の要約（一覧と保存ダイアログ）でカテゴリ名を引く。カテゴリを含む条件が無いときは購読しない。
  const needsCategories =
    applied.categoryId !== "" ||
    [...saved, ...recent].some((entry) => new URLSearchParams(entry.query).has("categoryId"));
  const categoriesQuery = useQuery(
    api.categories.queries.listForSettings,
    needsCategories ? {} : "skip",
  );
  const categoryNames = useMemo(() => {
    if (!Array.isArray(categoriesQuery)) return undefined;
    return new Map<string, string>(
      (categoriesQuery as Array<{ _id: string; name: string; isActive?: boolean }>).map(
        (category) => [
          category._id,
          category.isActive === false ? `${category.name}（無効化済み）` : category.name,
        ],
      ),
    );
  }, [categoriesQuery]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const [actionError, setActionError] = useState("");

  const canSave = isValid && hasSearchCondition(applied);
  const trimmedName = name.trim();
  const nameTooLong = trimmedName.length > MAX_SAVED_SEARCH_NAME_LENGTH;
  const appliedQuery = expenseSearchFormToSearchParams(applied).toString();

  const openDialog = () => {
    setName("");
    setDialogError("");
    setDialogOpen(true);
  };

  const closeDialog = () => {
    if (!saving) setDialogOpen(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setDialogError("");
    try {
      await saveSearch({ name: trimmedName, query: appliedQuery });
      setDialogOpen(false);
    } catch (error) {
      setDialogError(getConvexErrorMessage(error, "検索条件を保存できませんでした。"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (entry: SavedSearchEntry) => {
    setActionError("");
    try {
      await deleteSearch({ savedExpenseSearchId: entry.id as Id<"savedExpenseSearches"> });
    } catch (error) {
      setActionError(getConvexErrorMessage(error, "保存した検索を削除できませんでした。"));
    }
  };

  return {
    actionError,
    appliedQuery,
    canSave,
    categoryNames,
    closeDialog,
    dialogError,
    dialogOpen,
    handleDelete,
    handleSave,
    name,
    nameTooLong,
    openDialog,
    recent,
    saved,
    saving,
    setActionError,
    setDialogOpen,
    setName,
    trimmedName,
    applyEntry: (entry: SavedSearchEntry) => onApply(entry.query),
  };
}
