import { Box, Button, Stack, TextField, Typography } from "@mui/material";
import { MAX_CATEGORY_DESCRIPTION_LENGTH } from "../../../../lib/domain/categories/category";
import { CategoryColorSwatches } from "./CategoryColorSwatches";
import type { CategorySettingsRowProps } from "./categorySettingsRowTypes";

type EditorProps = Pick<
  CategorySettingsRowProps,
  | "category"
  | "clearEditFieldError"
  | "editColor"
  | "editDescription"
  | "editFieldErrors"
  | "editIsDirty"
  | "editName"
  | "onCancelEdit"
  | "onEditColorChange"
  | "onEditDescriptionChange"
  | "onEditNameChange"
  | "onReactivate"
  | "onRequestDeactivate"
  | "onUpdate"
> & { editSaving: boolean; reactivateSaving: boolean };

/** カテゴリ編集フォームと有効化操作を表示する。 */
export function CategorySettingsRowEditor({
  category,
  clearEditFieldError,
  editColor,
  editDescription,
  editFieldErrors,
  editIsDirty,
  editName,
  editSaving,
  reactivateSaving,
  onCancelEdit,
  onEditColorChange,
  onEditDescriptionChange,
  onEditNameChange,
  onReactivate,
  onRequestDeactivate,
  onUpdate,
}: EditorProps) {
  return (
    <Stack className="category-settings-editor" spacing={1.5}>
      <Box className="category-settings-editor-fields">
        {editIsDirty ? (
          <Typography
            className="category-settings-dirty-notice"
            color="warning.dark"
            variant="caption"
          >
            未保存の変更があります。保存またはキャンセルしてください。
          </Typography>
        ) : null}
        <TextField
          autoFocus
          className="category-settings-field-name"
          disabled={editSaving}
          error={Boolean(editFieldErrors.name)}
          fullWidth
          helperText={editFieldErrors.name}
          label="カテゴリ名を編集"
          name="editCategoryName"
          onChange={(event) => {
            onEditNameChange(event.target.value);
            clearEditFieldError("name");
          }}
          value={editName}
        />
        <TextField
          className="category-settings-field-color"
          disabled={editSaving}
          error={Boolean(editFieldErrors.color)}
          helperText={editFieldErrors.color}
          label="カテゴリ色"
          name="editCategoryColor"
          onChange={(event) => {
            onEditColorChange(event.target.value);
            clearEditFieldError("color");
          }}
          slotProps={{ inputLabel: { shrink: true } }}
          type="color"
          value={editColor}
          sx={{ width: "100%" }}
        />
        <CategoryColorSwatches
          disabled={editSaving}
          onChange={(color) => {
            onEditColorChange(color);
            clearEditFieldError("color");
          }}
          value={editColor}
        />
        <TextField
          className="category-settings-field-description"
          disabled={editSaving}
          error={Boolean(editFieldErrors.description)}
          fullWidth
          helperText={
            editFieldErrors.description ??
            `${editDescription.length}/${MAX_CATEGORY_DESCRIPTION_LENGTH}`
          }
          label="カテゴリのAI分類ヒント"
          name="editCategoryDescription"
          multiline
          minRows={4}
          onChange={(event) => {
            onEditDescriptionChange(event.target.value);
            clearEditFieldError("description");
          }}
          slotProps={{ htmlInput: { maxLength: MAX_CATEGORY_DESCRIPTION_LENGTH } }}
          value={editDescription}
        />
        <Stack className="category-settings-editor-actions" direction="row" spacing={1}>
          <Button
            disabled={editSaving}
            onClick={onUpdate}
            size="small"
            sx={{ fontSize: "0.8125rem", lineHeight: 1.4, whiteSpace: "nowrap" }}
            variant="contained"
          >
            {editSaving ? "保存中…" : "変更を保存"}
          </Button>
          <Button
            disabled={editSaving}
            onClick={onCancelEdit}
            size="small"
            sx={{ fontSize: "0.8125rem", lineHeight: 1.4, whiteSpace: "nowrap" }}
          >
            キャンセル
          </Button>
        </Stack>
      </Box>
      <Box className="category-settings-deactivate">
        {category.isActive ? (
          <Button
            aria-label={`${category.name}を無効化`}
            color="error"
            onClick={() => onRequestDeactivate(category)}
            size="small"
            variant="outlined"
          >
            無効化
          </Button>
        ) : (
          <Button
            aria-label={`${category.name}を有効化`}
            disabled={reactivateSaving}
            onClick={() => onReactivate(category._id)}
            size="small"
            variant="outlined"
          >
            {reactivateSaving ? "有効化中…" : "有効化"}
          </Button>
        )}
      </Box>
    </Stack>
  );
}
