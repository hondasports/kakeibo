import { Box, Collapse } from "@mui/material";
import type { CategorySettingsRowProps } from "./categorySettingsRowTypes";
import { CategorySettingsRowEditor } from "./CategorySettingsRowEditor";
import { CategorySettingsRowSummary } from "./CategorySettingsRowSummary";

/** カテゴリ1件の概要行と編集領域を組み立てる。 */
export function CategorySettingsRow(props: CategorySettingsRowProps) {
  const { category, isEditing, savingTarget } = props;
  const editSaving = savingTarget === `edit-${category._id}`;
  const reactivateSaving = savingTarget === `reactivate-${category._id}`;
  const moveSaving = savingTarget === `move-${category._id}`;
  const moveDisabled = editSaving || moveSaving;

  return (
    <Box aria-label={`カテゴリ ${category.name}`} className="category-settings-row" component="li">
      <CategorySettingsRowSummary
        canMoveDown={props.canMoveDown}
        canMoveUp={props.canMoveUp}
        category={category}
        isEditing={isEditing}
        moveDisabled={moveDisabled}
        onBeginEdit={props.onBeginEdit}
        onMove={props.onMove}
      />
      <Collapse id={`category-editor-${category._id}`} in={isEditing} unmountOnExit>
        <CategorySettingsRowEditor
          category={category}
          clearEditFieldError={props.clearEditFieldError}
          editColor={props.editColor}
          editDescription={props.editDescription}
          editFieldErrors={props.editFieldErrors}
          editIsDirty={props.editIsDirty}
          editName={props.editName}
          editSaving={editSaving}
          reactivateSaving={reactivateSaving}
          onCancelEdit={props.onCancelEdit}
          onEditColorChange={props.onEditColorChange}
          onEditDescriptionChange={props.onEditDescriptionChange}
          onEditNameChange={props.onEditNameChange}
          onReactivate={props.onReactivate}
          onRequestDeactivate={props.onRequestDeactivate}
          onUpdate={props.onUpdate}
        />
      </Collapse>
    </Box>
  );
}
