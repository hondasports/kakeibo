import { api } from "../../../../convex/_generated/api";
import { useMutation } from "convex/react";
import { useState } from "react";
import DeleteIcon from "@mui/icons-material/Delete";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Stack,
  Typography,
} from "@mui/material";
import { formatYen } from "../../../../lib/domain/common/currency";
import type { ExpenseEntryFavoriteListItem } from "../types/entryFavorite";
import type { ExpenseEntryPrefill } from "../types/prefill";

export function EntryFavoritesDialog({
  categoryNames,
  favorites,
  open,
  onApply,
  onClose,
}: {
  categoryNames: Map<string, string>;
  favorites: ExpenseEntryFavoriteListItem[] | undefined;
  open: boolean;
  onApply: (prefill: ExpenseEntryPrefill) => void;
  onClose: () => void;
}) {
  const deleteFavorite = useMutation(api.entryFavorites.mutations.deleteEntryFavorite);
  const [actionError, setActionError] = useState("");

  const handleDelete = async (entryFavoriteId: string) => {
    setActionError("");
    try {
      await deleteFavorite({
        entryFavoriteId: entryFavoriteId as never,
      });
    } catch {
      setActionError("お気に入りの削除に失敗しました");
    }
  };

  return (
    <Dialog aria-label="お気に入りから入力" fullWidth maxWidth="sm" onClose={onClose} open={open}>
      <DialogTitle>お気に入りから入力</DialogTitle>
      <DialogContent>
        {actionError && (
          <Alert severity="error" sx={{ mb: 1 }} variant="outlined">
            {actionError}
          </Alert>
        )}
        {favorites === undefined ? (
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            読み込んでいます…
          </Typography>
        ) : favorites.length === 0 ? (
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            お気に入りはまだありません。「お気に入りに保存」で登録できます。
          </Typography>
        ) : (
          <List>
            {favorites.map((favorite) => (
              <ListItem
                key={favorite.id}
                secondaryAction={
                  <Stack direction="row" spacing={0.5}>
                    <Button
                      onClick={() =>
                        onApply({
                          title: favorite.title,
                          categoryId: favorite.categoryId,
                          amountYen: favorite.amountYen,
                          memo: favorite.memo,
                        })
                      }
                      size="small"
                      type="button"
                    >
                      選ぶ
                    </Button>
                    <IconButton
                      aria-label={`${favorite.title}をお気に入りから削除`}
                      edge="end"
                      onClick={() => void handleDelete(favorite.id)}
                    >
                      <DeleteIcon />
                    </IconButton>
                  </Stack>
                }
              >
                <ListItemText
                  primary={`${favorite.title} ${formatYen(favorite.amountYen)}`}
                  secondary={categoryNames.get(favorite.categoryId) ?? "不明なカテゴリ"}
                />
              </ListItem>
            ))}
          </List>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} type="button">
          閉じる
        </Button>
      </DialogActions>
    </Dialog>
  );
}
