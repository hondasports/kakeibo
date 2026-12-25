import { Box, Typography } from "@mui/material";
import { useRef, type KeyboardEvent } from "react";
import { getListboxTargetIndex } from "../../../utils/listboxNavigation";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutline } from "../../ui";
import type { ExpenseEntryCategory } from "../types/types";

/** カテゴリgrid内で矢印キー移動とEnter/Space選択を処理する。 */
export function useCategoryGridKeyboard({
  categories,
  columnCount,
  onSelect,
}: {
  categories: ExpenseEntryCategory[];
  columnCount: number;
  onSelect: (categoryId: string) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>, index: number) => {
    const category = categories[index];
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(category._id);
      return;
    }
    const targetIndex = getListboxTargetIndex({
      columnCount,
      currentIndex: index,
      itemCount: categories.length,
      key: event.key,
    });
    if (targetIndex === null) {
      return;
    }
    event.preventDefault();
    if (targetIndex !== index) {
      onSelect(categories[targetIndex]._id);
    }
    const target = gridRef.current?.children[targetIndex];
    if (target instanceof HTMLElement) {
      target.focus();
    }
  };
  return { gridRef, handleKeyDown };
}

/** 選択状態に応じたカテゴリ名の表示を返す。 */
function CategoryGridOptionLabel({ compact, name }: { compact: boolean; name: string }) {
  return compact ? <Typography variant="caption">{name}</Typography> : <span>{name}</span>;
}

/** 1件のカテゴリ選択肢を表示する。 */
export function CategoryGridOption({
  ariaDescribedBy,
  category,
  compact,
  isSelected,
  tabIndex,
  onKeyDown,
  onSelect,
}: {
  ariaDescribedBy?: string;
  category: ExpenseEntryCategory;
  compact: boolean;
  isSelected: boolean;
  tabIndex: number;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  onSelect: (categoryId: string) => void;
}) {
  return (
    <Box
      aria-describedby={ariaDescribedBy}
      aria-label={`${category.name}${isSelected ? " 選択中" : ""}`}
      aria-selected={isSelected}
      className="category-button"
      role="option"
      tabIndex={tabIndex}
      onClick={() => onSelect(category._id)}
      onKeyDown={onKeyDown}
      sx={{
        border: "1px solid",
        borderColor: isSelected ? "primary.main" : "divider",
        borderRadius: 1,
        bgcolor: isSelected ? "primary.main" : "background.paper",
        color: isSelected ? "primary.contrastText" : "text.primary",
        fontWeight: isSelected ? 700 : 500,
        minHeight: compact
          ? { xs: designTokens.size.buttonMinHeightSp, md: designTokens.size.inputMinHeight }
          : designTokens.size.buttonMinHeightSp,
        px: 1,
        py: compact ? 0.75 : 1.25,
        textAlign: "center",
        ...(compact && { display: "flex", flexDirection: "column", justifyContent: "center" }),
        cursor: "pointer",
        "&:focus-visible": focusVisibleOutline,
      }}
    >
      <CategoryGridOptionLabel compact={compact} name={category.name} />
    </Box>
  );
}
