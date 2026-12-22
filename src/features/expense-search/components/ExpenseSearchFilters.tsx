import { Box, Button, Collapse, Stack, Typography, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useState } from "react";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import { ExpenseSearchSection } from "./ExpenseSearchSection";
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
      <Stack spacing={{ xs: 2, md: 2.5 }}>
        <Box
          sx={{
            display: "grid",
            gap: 2,
            gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
          }}
        >
          <EntryTypeFilterSection state={props.state} onChange={props.onChange} />
          <SortOrderFilterSection state={props.state} onChange={props.onChange} />
        </Box>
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

  return (
    <ExpenseSearchSection title="検索条件">
      {isCompact ? (
        <Box>
          <Stack
            direction="row"
            spacing={1.5}
            sx={{ alignItems: "center", flexWrap: "wrap" }}
            useFlexGap
          >
            <Button
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((open) => !open)}
              sx={{ minHeight: designTokens.size.buttonMinHeightSp, ...focusVisibleOutlineSx }}
              variant="outlined"
            >
              {filtersOpen ? "絞り込み条件を閉じる" : "絞り込み条件を開く"}
            </Button>
            {props.hasUnappliedChanges ? (
              <Typography sx={{ color: "text.secondary" }} variant="caption">
                変更はまだ適用されていません
              </Typography>
            ) : null}
          </Stack>
          <Collapse in={filtersOpen}>
            <Box sx={{ pt: 2 }}>{form}</Box>
          </Collapse>
        </Box>
      ) : (
        form
      )}
    </ExpenseSearchSection>
  );
}
