import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import type { ExpenseEntryWorkbenchProps } from "./ExpenseEntryWorkbench";

type EntryPrefill = Parameters<ExpenseEntryWorkbenchProps["applyEntryPrefill"]>[0];

/** 単一入力のお気に入り保存・適用ダイアログを管理する。 */
export function useExpenseEntryFavorites({
  applyEntryPrefill,
  currentCategoryId,
  isMultiMode,
  memo,
  shopName,
  sourceAmountNum,
}: {
  applyEntryPrefill: (prefill: EntryPrefill) => void;
  currentCategoryId: string;
  isMultiMode: boolean;
  memo: string;
  shopName: string;
  sourceAmountNum: number;
}) {
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [favoriteMessage, setFavoriteMessage] = useState("");
  const favorites = useQuery(api.entryFavorites.queries.listEntryFavorites);
  const saveEntryFavorite = useMutation(api.entryFavorites.mutations.saveEntryFavorite);
  const canSaveFavorite =
    !isMultiMode && shopName.trim() !== "" && sourceAmountNum > 0 && currentCategoryId !== "";

  const handleSaveFavorite = async () => {
    try {
      await saveEntryFavorite({
        title: shopName,
        categoryId: currentCategoryId as Id<"categories">,
        amountYen: sourceAmountNum,
        memo: memo || undefined,
      });
      setFavoriteMessage("お気に入りに保存しました");
    } catch {
      setFavoriteMessage("お気に入りの保存に失敗しました");
    }
  };

  const applyFavorite = (prefill: EntryPrefill) => {
    applyEntryPrefill(prefill);
    setFavoritesOpen(false);
  };

  return {
    applyFavorite,
    canSaveFavorite,
    closeFavorites: () => setFavoritesOpen(false),
    closeFavoriteMessage: () => setFavoriteMessage(""),
    favoriteMessage,
    favorites,
    favoritesOpen,
    handleSaveFavorite,
    openFavorites: () => setFavoritesOpen(true),
  };
}
