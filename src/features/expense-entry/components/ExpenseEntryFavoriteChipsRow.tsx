import { Box, Button, Chip } from "@mui/material";
import { currencyFormatter } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import type { ExpenseEntryFavoriteListItem } from "../types/entryFavorite";
import type { ExpenseEntryPrefill } from "../types/prefill";

const MAX_VISIBLE_FAVORITES = 3;

function formatFavoriteChipAmount(amountYen: number) {
  return `¥${currencyFormatter.format(amountYen)}`;
}

function toEntryPrefill(favorite: ExpenseEntryFavoriteListItem): ExpenseEntryPrefill {
  return {
    title: favorite.title,
    categoryId: favorite.categoryId,
    amountYen: favorite.amountYen,
    memo: favorite.memo,
  };
}

const favoriteControlSx = {
  maxWidth: "100%",
  ...focusVisibleOutlineSx,
} as const;

const favoriteChipSx = {
  ...favoriteControlSx,
  minHeight: designTokens.size.buttonMinHeight,
  "@media not all and (min-width: 900px)": {
    minHeight: designTokens.size.buttonMinHeightSp,
  },
} as const;

function FavoriteChipLabel({ favorite }: { favorite: ExpenseEntryFavoriteListItem }) {
  return (
    <Box
      component="span"
      sx={{ alignItems: "baseline", display: "inline-flex", maxWidth: "100%", minWidth: 0 }}
    >
      <Box
        component="span"
        sx={{
          maxWidth: "8em",
          minWidth: 0,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {favorite.title}
      </Box>
      <Box
        component="span"
        sx={{ color: "text.secondary", flexShrink: 0, fontWeight: 500, marginLeft: 0.5 }}
      >
        {formatFavoriteChipAmount(favorite.amountYen)}
      </Box>
    </Box>
  );
}

/** 単一支出入力の上に出す、お気に入りの静かなチップ行。 */
export function ExpenseEntryFavoriteChipsRow({
  favorites,
  onApply,
  onOpenDialog,
}: {
  favorites: ExpenseEntryFavoriteListItem[] | undefined;
  onApply: (prefill: ExpenseEntryPrefill) => void;
  onOpenDialog: () => void;
}) {
  if (!favorites || favorites.length === 0) return null;

  const visibleFavorites = favorites.slice(0, MAX_VISIBLE_FAVORITES);
  const hiddenCount = favorites.length - visibleFavorites.length;
  const actionLabel = hiddenCount > 0 ? `ほか${hiddenCount}件` : "管理";
  const actionAriaLabel =
    hiddenCount > 0 ? `ほか${hiddenCount}件のお気に入りを開く` : "お気に入りを管理";

  return (
    <Box
      aria-label="お気に入り"
      role="group"
      sx={{
        alignItems: "center",
        display: "flex",
        flexWrap: "wrap",
        gap: 1,
        maxWidth: "100%",
        minWidth: 0,
      }}
    >
      {visibleFavorites.map((favorite) => {
        const amountLabel = formatFavoriteChipAmount(favorite.amountYen);
        return (
          <Chip
            aria-label={`${favorite.title} ${amountLabel}をフォームに入れる`}
            component="button"
            key={favorite.id}
            label={<FavoriteChipLabel favorite={favorite} />}
            onClick={() => onApply(toEntryPrefill(favorite))}
            sx={favoriteChipSx}
            type="button"
            variant="outlined"
          />
        );
      })}
      <Button
        aria-label={actionAriaLabel}
        onClick={onOpenDialog}
        size="small"
        sx={favoriteControlSx}
        type="button"
        variant="text"
      >
        {actionLabel}
      </Button>
    </Box>
  );
}
