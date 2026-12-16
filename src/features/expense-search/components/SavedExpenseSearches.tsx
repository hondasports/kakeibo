import { Stack } from "@mui/material";
import type { ExpenseSearchFormState } from "../lib/searchParams";
import { ExpenseSearchSection } from "./ExpenseSearchSection";
import {
  SavedSearchActionError,
  SavedSearchEntriesSection,
  SaveCurrentSearchButton,
  SaveExpenseSearchDialog,
} from "./SavedExpenseSearchSections";
import { useSavedExpenseSearchesController } from "./useSavedExpenseSearchesController";

/** 検索条件の保存、保存した検索・最近の検索の再適用と削除。 */
export function SavedExpenseSearches({
  applied,
  isValid,
  onApply,
}: {
  applied: ExpenseSearchFormState;
  isValid: boolean;
  onApply: (query: string) => void;
}) {
  const controller = useSavedExpenseSearchesController({ applied, isValid, onApply });

  return (
    <ExpenseSearchSection title="検索条件の保存">
      <Stack spacing={2}>
        <SaveCurrentSearchButton canSave={controller.canSave} onOpen={controller.openDialog} />

        {controller.actionError ? (
          <SavedSearchActionError
            error={controller.actionError}
            onClose={() => controller.setActionError("")}
          />
        ) : null}

        <SavedSearchEntriesSection
          ariaLabel="保存した検索"
          categoryNames={controller.categoryNames}
          entries={controller.saved}
          onApply={controller.applyEntry}
          onDelete={controller.handleDelete}
          title="保存した検索"
          useEntryNames
        />

        <SavedSearchEntriesSection
          ariaLabel="最近の検索"
          categoryNames={controller.categoryNames}
          entries={controller.recent}
          onApply={controller.applyEntry}
          title="最近の検索"
          useEntryNames={false}
        />

        <SaveExpenseSearchDialog controller={controller} />
      </Stack>
    </ExpenseSearchSection>
  );
}
