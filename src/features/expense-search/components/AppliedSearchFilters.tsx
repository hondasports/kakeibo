import { Chip, Stack } from "@mui/material";
import { designTokens } from "../../../designTokens";
import type { ExpenseSearchFormState } from "../lib/searchParams";
import { focusVisibleInnerOutlineSx, focusVisibleOutlineSx } from "../../ui";
import { ExpenseSearchSection } from "./ExpenseSearchSection";
import { describeSearchFilters, type SearchFilterChipKey } from "../lib/searchFilterLabels";

const appliedFilterChipSx = {
  borderRadius: designTokens.radius.pill,
  height: designTokens.size.buttonMinHeightSp,
  ...focusVisibleOutlineSx,
  "& .MuiChip-label": {
    fontVariantNumeric: "tabular-nums",
    px: 1.5,
  },
  "& .MuiChip-deleteIcon": {
    borderRadius: "50%",
    fontSize: designTokens.size.iconAction,
    marginLeft: "-17px",
    marginRight: "-6px",
    padding: "11px",
    ...focusVisibleInnerOutlineSx,
  },
};

export function AppliedSearchFilters({
  state,
  categoryLabel,
  onChange,
}: {
  state: ExpenseSearchFormState;
  categoryLabel?: string;
  onChange: (state: ExpenseSearchFormState) => void;
}) {
  const removers: Record<SearchFilterChipKey, () => void> = {
    entryType: () => onChange({ ...state, entryType: "all" }),
    shopQuery: () => onChange({ ...state, shopQuery: "" }),
    categoryId: () => onChange({ ...state, categoryId: "" }),
    minAmountYen: () => onChange({ ...state, minAmountYen: "" }),
    maxAmountYen: () => onChange({ ...state, maxAmountYen: "" }),
    dateRange: () => onChange({ ...state, startDate: "", endDate: "" }),
  };
  const chips = describeSearchFilters(state, categoryLabel);

  if (chips.length === 0) {
    return null;
  }

  return (
    <ExpenseSearchSection title="絞り込み中">
      <Stack
        aria-label="適用中の絞り込み"
        direction="row"
        spacing={1}
        sx={{ flexWrap: "wrap" }}
        useFlexGap
      >
        {chips.map((chip) => (
          <Chip
            key={chip.key}
            label={chip.label}
            onDelete={removers[chip.key]}
            sx={appliedFilterChipSx}
          />
        ))}
      </Stack>
    </ExpenseSearchSection>
  );
}
