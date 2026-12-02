import type { ExpenseSearchFieldErrors, ExpenseSearchFormState } from "../lib/searchParams";

export type ExpenseSearchCategoryOption = {
  _id: string;
  name: string;
};

export type ExpenseSearchFiltersProps = {
  categories: ExpenseSearchCategoryOption[];
  state: ExpenseSearchFormState;
  errors?: ExpenseSearchFieldErrors;
  hasUnappliedChanges?: boolean;
  onChange: (state: ExpenseSearchFormState) => void;
  onClear: () => void;
  onSubmit: () => void;
  weekStartDay?: number;
};
