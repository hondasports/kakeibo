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
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { MAX_SAVED_SEARCH_NAME_LENGTH } from "../../../../lib/domain/savedExpenseSearches/savedExpenseSearch";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import { summarizeSearchQuery } from "../lib/searchFilterLabels";
import type {
  SavedSearchEntry,
  useSavedExpenseSearchesController,
} from "./useSavedExpenseSearchesController";

type Controller = ReturnType<typeof useSavedExpenseSearchesController>;
type CategoryNames = Controller["categoryNames"];

/** 現在の検索条件を保存する操作を表示する。 */
export function SaveCurrentSearchButton({
  canSave,
  onOpen,
}: {
  canSave: boolean;
  onOpen: () => void;
}) {
  return (
    <Stack>
      <Button
        disabled={!canSave}
        onClick={onOpen}
        sx={{
          alignSelf: "flex-start",
          minHeight: designTokens.size.buttonMinHeightSp,
          ...focusVisibleOutlineSx,
        }}
        variant="outlined"
      >
        この条件を保存
      </Button>
    </Stack>
  );
}

/** 保存済み検索の操作失敗を表示する。 */
export function SavedSearchActionError({ error, onClose }: { error: string; onClose: () => void }) {
  return (
    <Alert onClose={onClose} severity="error" variant="outlined">
      {error}
    </Alert>
  );
}

/** 検索条件一覧を再適用・削除操作つきで表示する。 */
export function SavedSearchEntriesSection({
  ariaLabel,
  categoryNames,
  entries,
  onApply,
  onDelete,
  title,
  useEntryNames,
}: {
  ariaLabel: string;
  categoryNames: CategoryNames;
  entries: SavedSearchEntry[];
  onApply: (entry: SavedSearchEntry) => void;
  onDelete?: (entry: SavedSearchEntry) => void;
  title: string;
  useEntryNames: boolean;
}) {
  if (entries.length === 0) return null;
  return (
    <Stack spacing={0.5}>
      <Typography sx={{ color: "text.secondary" }} component="h3" variant="subtitle2">
        {title}
      </Typography>
      <List aria-label={ariaLabel} dense disablePadding role="list">
        {entries.map((entry) => (
          <ListItem
            disablePadding
            key={entry.id}
            secondaryAction={
              onDelete ? (
                <IconButton
                  aria-label={`${entry.name ?? "保存した検索"}を保存した検索から削除`}
                  edge="end"
                  onClick={() => void onDelete(entry)}
                  sx={{
                    width: designTokens.size.buttonMinHeightSp,
                    height: designTokens.size.buttonMinHeightSp,
                    ...focusVisibleOutlineSx,
                  }}
                >
                  <DeleteIcon />
                </IconButton>
              ) : undefined
            }
          >
            <ListItemButton
              onClick={() => onApply(entry)}
              sx={{ minHeight: designTokens.size.buttonMinHeightSp, ...focusVisibleOutlineSx }}
            >
              <ListItemText
                primary={
                  useEntryNames ? entry.name : summarizeSearchQuery(entry.query, categoryNames)
                }
                secondary={
                  useEntryNames ? summarizeSearchQuery(entry.query, categoryNames) : undefined
                }
              />
            </ListItemButton>
          </ListItem>
        ))}
      </List>
    </Stack>
  );
}

/** 検索条件の保存名入力と保存操作を表示する。 */
export function SaveExpenseSearchDialog({ controller }: { controller: Controller }) {
  return (
    <Dialog
      aria-labelledby="save-expense-search-title"
      fullWidth
      maxWidth="xs"
      onClose={controller.closeDialog}
      open={controller.dialogOpen}
    >
      <DialogTitle id="save-expense-search-title">検索条件を保存</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            {summarizeSearchQuery(controller.appliedQuery, controller.categoryNames)}
          </Typography>
          {controller.dialogError ? (
            <Alert severity="error" variant="outlined">
              {controller.dialogError}
            </Alert>
          ) : null}
          <TextField
            autoFocus
            error={controller.nameTooLong}
            fullWidth
            helperText={
              controller.nameTooLong
                ? `名前は${MAX_SAVED_SEARCH_NAME_LENGTH}文字以内で入力してください`
                : `${MAX_SAVED_SEARCH_NAME_LENGTH}文字まで`
            }
            label="名前"
            onChange={(event) => controller.setName(event.target.value)}
            placeholder="例: 先月の食費"
            value={controller.name}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          disabled={controller.saving}
          onClick={() => controller.setDialogOpen(false)}
          sx={{ minHeight: designTokens.size.buttonMinHeightSp, ...focusVisibleOutlineSx }}
          type="button"
        >
          キャンセル
        </Button>
        <Button
          disabled={
            controller.saving || controller.trimmedName.length === 0 || controller.nameTooLong
          }
          onClick={() => void controller.handleSave()}
          sx={{ minHeight: designTokens.size.buttonMinHeightSp, ...focusVisibleOutlineSx }}
          type="button"
          variant="contained"
        >
          {controller.saving ? "保存中…" : "保存する"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
