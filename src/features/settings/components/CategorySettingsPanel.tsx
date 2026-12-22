import { Alert, Box, Button, Skeleton, Snackbar, Stack, Typography } from "@mui/material";
import { ConfirmDangerousActionDialog } from "../../group-admin";
import { useCategorySettings } from "../hooks/useCategorySettings";
import { CategoryCreateSection } from "./CategoryCreateSection";
import { CategorySettingsList } from "./CategorySettingsList";
import { useCategorySettingsPanelDialogs } from "./useCategorySettingsPanelDialogs";

/** カテゴリ設定の一覧・作成・確認ダイアログを組み立てる。 */
export function CategorySettingsPanel() {
  const settings = useCategorySettings();
  const dialogs = useCategorySettingsPanelDialogs(settings);

  return (
    <Stack spacing={2.5}>
      <Box>
        <Typography component="h2" variant="h5">
          カテゴリ
        </Typography>
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          支出入力に使うカテゴリと利用状態を確認します。分類ヒントは、レシート明細をカテゴリー分類するときのAI判断に使用します。
        </Typography>
      </Box>

      {settings.error ? (
        <Alert
          action={
            settings.canRetry ? (
              <Button color="inherit" onClick={() => void settings.retryLastFailed()} size="small">
                再試行
              </Button>
            ) : undefined
          }
          severity="error"
          variant="outlined"
        >
          {settings.error}
        </Alert>
      ) : null}

      {settings.categories === undefined ? (
        <Stack aria-label="カテゴリを読み込んでいます" spacing={1}>
          <Skeleton height={48} variant="rounded" />
          <Skeleton height={48} variant="rounded" />
        </Stack>
      ) : settings.categories.length === 0 ? (
        <Alert
          action={
            <Button color="inherit" onClick={() => settings.setIsCreateOpen(true)} size="small">
              最初のカテゴリを追加
            </Button>
          }
          severity="info"
          variant="outlined"
        >
          カテゴリがまだありません。
        </Alert>
      ) : (
        <CategorySettingsList
          categories={settings.categories}
          clearEditFieldError={settings.clearEditFieldError}
          editColor={settings.editColor}
          editDescription={settings.editDescription}
          editFieldErrors={settings.editFieldErrors}
          editIsDirty={settings.editIsDirty}
          editName={settings.editName}
          editingId={settings.editingId}
          onBeginEdit={dialogs.handleRequestBeginEdit}
          onCancelEdit={dialogs.handleRequestCancelEdit}
          onEditColorChange={settings.setEditColor}
          onEditDescriptionChange={settings.setEditDescription}
          onEditNameChange={settings.setEditName}
          onMove={(category, direction) =>
            void settings.handleMoveCategory(category._id, direction)
          }
          onReactivate={(categoryId) => void settings.handleReactivate(categoryId)}
          onRequestDeactivate={dialogs.setPendingDeactivate}
          onUpdate={() => void settings.handleUpdate()}
          savingTarget={settings.savingTarget}
        />
      )}

      <CategoryCreateSection
        clearCreateFieldError={settings.clearCreateFieldError}
        createFieldErrors={settings.createFieldErrors}
        handleCreate={settings.handleCreate}
        isCreateOpen={settings.isCreateOpen}
        newColor={settings.newColor}
        newDescription={settings.newDescription}
        newName={settings.newName}
        savingTarget={settings.savingTarget}
        setIsCreateOpen={settings.setIsCreateOpen}
        setNewColor={settings.setNewColor}
        setNewDescription={settings.setNewDescription}
        setNewName={settings.setNewName}
      />

      <ConfirmDangerousActionDialog
        confirmLabel="無効化する"
        confirming={dialogs.deactivateConfirming}
        description={`「${dialogs.pendingDeactivate?.name ?? ""}」を無効化します。過去の家計記録や集計には影響しませんが、入力画面やAI分類の候補からは表示されなくなります。あとから再有効化できます。`}
        onCancel={() => dialogs.setPendingDeactivate(null)}
        onConfirm={dialogs.handleConfirmDeactivate}
        open={dialogs.pendingDeactivate !== null}
        title="カテゴリを無効化しますか？"
      />

      <ConfirmDangerousActionDialog
        confirmLabel="破棄する"
        confirming={false}
        description={dialogs.discardDescription}
        onCancel={() => dialogs.setPendingDiscard(null)}
        onConfirm={dialogs.handleConfirmDiscard}
        open={dialogs.pendingDiscard !== null}
        title="変更を破棄しますか？"
      />

      <Snackbar
        anchorOrigin={{ horizontal: "center", vertical: "bottom" }}
        autoHideDuration={3000}
        onClose={() => settings.setSnackbar("")}
        open={settings.snackbar !== ""}
      >
        <Alert
          aria-live="polite"
          onClose={() => settings.setSnackbar("")}
          severity="success"
          variant="outlined"
        >
          {settings.snackbar}
        </Alert>
      </Snackbar>
    </Stack>
  );
}
