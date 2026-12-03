import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation } from "convex/react";
import { UNCATEGORIZED_CATEGORY_ID } from "../../../../lib/domain/expenseSearch/filter";
import { hasSearchCondition } from "../lib/searchFilterLabels";
import {
  diffExpenseSearchFormState,
  EMPTY_EXPENSE_SEARCH_FORM,
  expenseSearchFormToSearchParams,
  expenseSearchPath,
  readExpenseSearchFormState,
  validateExpenseSearchForm,
  type ExpenseSearchFormState,
} from "../lib/searchParams";

/** 最近の検索記録だけを失敗許容で保存する。 */
function useRecordRecentSearch() {
  const recordRecentSearch = useMutation(
    api.savedExpenseSearches.mutations.recordRecentExpenseSearch,
  );

  return async (query: string) => {
    try {
      await recordRecentSearch({ query });
    } catch {
      // 記録できなくても検索結果の表示には影響しない
    }
  };
}

/** 検索フォームの下書き・適用条件・URL遷移を同期する。 */
export function useExpenseSearchFormController() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const appliedKey = searchParams.toString();
  const applied = readExpenseSearchFormState(searchParams);
  const [draftKey, setDraftKey] = useState(appliedKey);
  const [draft, setDraft] = useState<ExpenseSearchFormState>(applied);
  const recordRecent = useRecordRecentSearch();

  // チップ削除・グラフクリックなど適用側の変化は差分だけdraftへ反映し、
  // フォームで編集中の未適用の値は消さない。
  if (draftKey !== appliedKey) {
    const previousApplied = readExpenseSearchFormState(new URLSearchParams(draftKey));
    const delta = diffExpenseSearchFormState(previousApplied, applied);
    setDraft((current) => ({ ...current, ...delta }));
    setDraftKey(appliedKey);
  }

  const draftValidation = validateExpenseSearchForm(draft);
  const appliedValidation = validateExpenseSearchForm(applied);
  const hasUnappliedChanges = Object.keys(diffExpenseSearchFormState(applied, draft)).length > 0;

  const handleApply = (next: ExpenseSearchFormState = draft) => {
    navigate(expenseSearchPath(next));
  };

  const handleSubmit = () => {
    if (!draftValidation.ok) {
      return;
    }
    handleApply(draft);
    if (hasSearchCondition(draft)) {
      void recordRecent(expenseSearchFormToSearchParams(draft).toString());
    }
  };

  // 保存・最近の検索は未適用の入力を残さずフォーム全体を置き換える。
  // 同じ条件の再選択はURLが変わらないため、結果を取り直す。
  const handleApplySavedQuery = (query: string, refreshResults: () => void) => {
    setDraft(readExpenseSearchFormState(new URLSearchParams(query)));
    const nextKey = new URLSearchParams(query).toString();
    setDraftKey(nextKey);
    if (nextKey === appliedKey) {
      refreshResults();
      return;
    }
    navigate(`/search?${query}`);
  };

  const handleClearAll = () => {
    setDraft(EMPTY_EXPENSE_SEARCH_FORM);
    handleApply(EMPTY_EXPENSE_SEARCH_FORM);
  };

  const handleChartRangeSelect = (startDate: string, endDate: string) => {
    handleApply({ ...applied, startDate, endDate });
  };

  const handleCategorySelect = (categoryId: string) => {
    handleApply({
      ...applied,
      // 集計側は未分類を空文字で返すため、フィルタ用のセンチネル値へ写像する
      categoryId: categoryId === "" ? UNCATEGORIZED_CATEGORY_ID : categoryId,
      entryType: "expense",
    });
  };

  return {
    applied,
    appliedKey,
    appliedValidation,
    draft,
    draftValidation,
    hasUnappliedChanges,
    handleApply,
    handleApplySavedQuery,
    handleCategorySelect,
    handleChartRangeSelect,
    handleClearAll,
    handleFilterChange: setDraft,
    handleSubmit,
  };
}
