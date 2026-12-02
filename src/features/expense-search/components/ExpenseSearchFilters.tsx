import { Box, Button, Collapse, Stack, Typography, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useState } from "react";
import {
  AmountDateRangeFilterSection,
  DatePresetFilterSection,
  EntryTypeFilterSection,
  ExpenseSearchFilterActions,
  KeywordCategoryFilterSection,
  SortOrderFilterSection,
} from "./ExpenseSearchFilterSections";
import { hasExpenseSearchFilter, resolveExpenseSearchDatePreset } from "./expenseSearchFilterModel";
import type { ExpenseSearchFiltersProps } from "./expenseSearchFilterTypes";

/** 履歴検索の条件入力フォームを組み立てる。 */
function ExpenseSearchFilterForm(props: ExpenseSearchFiltersProps) {
  const hasFilter = hasExpenseSearchFilter(props.state);
  const selectedPreset = resolveExpenseSearchDatePreset(props.state, props.weekStartDay);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit();
      }}
    >
      <Stack spacing={2}>
        <EntryTypeFilterSection state={props.state} onChange={props.onChange} />
        <SortOrderFilterSection state={props.state} onChange={props.onChange} />
        <KeywordCategoryFilterSection
          categories={props.categories}
          state={props.state}
          errors={props.errors}
          onChange={props.onChange}
        />
        <DatePresetFilterSection
          state={props.state}
          selectedPreset={selectedPreset}
          weekStartDay={props.weekStartDay}
          onChange={props.onChange}
        />
        <AmountDateRangeFilterSection
          state={props.state}
          errors={props.errors}
          onChange={props.onChange}
        />
        <ExpenseSearchFilterActions
          hasFilter={hasFilter}
          hasUnappliedChanges={props.hasUnappliedChanges ?? false}
          onClear={props.onClear}
        />
      </Stack>
    </form>
  );
}

/** 画面幅に応じて履歴検索フィルタを常時表示または開閉表示する。 */
export function ExpenseSearchFilters(props: ExpenseSearchFiltersProps) {
  const theme = useTheme();
  const isCompact = useMediaQuery(theme.breakpoints.down("sm"));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const form = <ExpenseSearchFilterForm {...props} />;

  if (!isCompact) {
    return form;
  }

  return (
    <Box>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
        <Button
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((open) => !open)}
          sx={{ minHeight: 44 }}
          variant="outlined"
        >
          {filtersOpen ? "絞り込み条件を閉じる" : "絞り込み条件を開く"}
        </Button>
        {props.hasUnappliedChanges ? (
          <Typography color="text.secondary" variant="caption">
            変更はまだ適用されていません
          </Typography>
        ) : null}
      </Stack>
      <Collapse in={filtersOpen}>
        <Box sx={{ pt: 2 }}>{form}</Box>
      </Collapse>
    </Box>
  );
}
