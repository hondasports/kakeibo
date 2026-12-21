import { Box, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { CategoryGridOption, useCategoryGridKeyboard } from "./CategoryGridParts";
import type { ExpenseEntryCategory } from "../types/types";

// 列数の正本。sx の gridTemplateColumns とキーボード移動の両方が参照するため App.css には書かない
const CATEGORY_GRID_COLUMNS = { xs: 2, md: 5 } as const;

export function CategoryGrid({
  ariaLabel,
  ariaDescribedBy,
  categories,
  selectedCategoryId,
  onSelect,
  compact = false,
}: {
  ariaLabel: string;
  ariaDescribedBy?: string;
  categories: ExpenseEntryCategory[];
  selectedCategoryId?: string;
  onSelect: (categoryId: string) => void;
  compact?: boolean;
}) {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"));
  const columnCount = isDesktop ? CATEGORY_GRID_COLUMNS.md : CATEGORY_GRID_COLUMNS.xs;
  const selectedIndex = categories.findIndex((category) => category._id === selectedCategoryId);
  const tabbableIndex = selectedIndex >= 0 ? selectedIndex : 0;
  const { gridRef, handleKeyDown } = useCategoryGridKeyboard({
    categories,
    columnCount,
    onSelect,
  });

  return (
    <Box
      ref={gridRef}
      className="category-grid"
      aria-describedby={ariaDescribedBy}
      aria-label={ariaLabel}
      role="listbox"
      sx={{
        gridTemplateColumns: {
          xs: `repeat(${CATEGORY_GRID_COLUMNS.xs}, minmax(0, 1fr))`,
          md: `repeat(${CATEGORY_GRID_COLUMNS.md}, minmax(0, 1fr))`,
        },
      }}
    >
      {categories.map((category, index) => {
        const isSelected = selectedCategoryId === category._id;
        return (
          <CategoryGridOption
            key={category._id}
            ariaDescribedBy={ariaDescribedBy}
            category={category}
            compact={compact}
            isSelected={isSelected}
            tabIndex={index === tabbableIndex ? 0 : -1}
            onKeyDown={(event) => handleKeyDown(event, index)}
            onSelect={onSelect}
          />
        );
      })}
    </Box>
  );
}
