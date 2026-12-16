import CloseIcon from "@mui/icons-material/Close";
import { Alert, Button, IconButton, Snackbar, Stack } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import { ConfirmDifferenceDialog } from "./ConfirmDifferenceDialog";
import { EntryFavoritesDialog } from "./EntryFavoritesDialog";
import { ExitMultiModeDialog } from "./ExitMultiModeDialog";
import { ExpenseFormActions } from "./ExpenseFormActions";
import { ExpenseFormHeading } from "./ExpenseFormHeading";
import { ExpenseMemoField } from "./ExpenseMemoField";
import { MultiEntryFields } from "./MultiEntryFields";
import { SingleEntryFields } from "./SingleEntryFields";
import { SourceSummary } from "./SourceSummary";
import { WeekDaySelector } from "./WeekDaySelector";
import type { ExpenseEntryWorkbenchProps } from "./ExpenseEntryWorkbench";
import type { useExpenseEntryFavorites } from "./useExpenseEntryFavorites";

type Favorites = ReturnType<typeof useExpenseEntryFavorites>;

/** 単一入力時のお気に入り操作を表示する。 */
export function ExpenseEntryFavoriteActions({ favorites }: { favorites: Favorites }) {
  return (
    <Stack direction="row" spacing={1}>
      <Button
        disableRipple
        onClick={favorites.openFavorites}
        size="small"
        sx={{ minHeight: designTokens.size.buttonMinHeightSp, ...focusVisibleOutlineSx }}
        type="button"
        variant="outlined"
      >
        お気に入りから入力
      </Button>
      <Button
        disableRipple
        disabled={!favorites.canSaveFavorite}
        onClick={() => void favorites.handleSaveFavorite()}
        size="small"
        sx={{ minHeight: designTokens.size.buttonMinHeightSp, ...focusVisibleOutlineSx }}
        type="button"
        variant="text"
      >
        お気に入りに保存
      </Button>
    </Stack>
  );
}

/** お気に入り保存結果を表示する。 */
export function ExpenseEntryFavoriteMessage({ favorites }: { favorites: Favorites }) {
  if (!favorites.favoriteMessage) return null;
  return (
    <Alert onClose={favorites.closeFavoriteMessage} severity="info" variant="outlined">
      {favorites.favoriteMessage}
    </Alert>
  );
}

/** 入力方式に応じた支出入力欄を組み立てる。 */
export function ExpenseEntryInputFields({
  favorites,
  props,
  sourceAmountNum,
}: {
  favorites: Favorites;
  props: ExpenseEntryWorkbenchProps;
  sourceAmountNum: number;
}) {
  const {
    weekStartDate,
    weekEndDate,
    categories,
    shopName,
    sourceAmount,
    date,
    isMultiMode,
    items,
    shopNameError,
    sourceAmountError,
    itemErrors,
    memo,
    memoError,
    difference,
    status,
    isUndoInProgress,
    apiError,
    setShopName,
    setSourceAmount,
    setMemo,
    setDate,
    handleEnterMultiMode,
    handleAddItem,
    handleRemoveItem,
    handleItemChange,
    handleExitMultiMode,
  } = props;
  const isOverExceeded = difference !== null && difference < 0;
  return (
    <Stack spacing={2.5} sx={{ maxWidth: "100%", minWidth: 0 }}>
      <ExpenseFormHeading isMultiMode={isMultiMode} />

      {apiError && (
        <Alert severity="error" variant="outlined">
          {apiError}
        </Alert>
      )}

      {isMultiMode ? (
        <SourceSummary shopName={shopName} sourceAmount={sourceAmountNum} />
      ) : (
        <SingleEntryFields
          categories={categories}
          categoryError={itemErrors[0]?.categoryId}
          itemCategoryId={items[0]?.categoryId}
          memo={memo}
          memoError={memoError}
          shopName={shopName}
          shopNameError={shopNameError}
          sourceAmount={sourceAmount}
          sourceAmountError={sourceAmountError}
          onCategoryChange={(categoryId) => handleItemChange(0, "categoryId", categoryId)}
          onMemoChange={setMemo}
          onShopNameChange={setShopName}
          onSourceAmountChange={setSourceAmount}
        />
      )}

      {isMultiMode && (
        <MultiEntryFields
          categories={categories}
          difference={difference}
          isSubmitting={status === "submitting"}
          itemErrors={itemErrors}
          items={items}
          sourceAmount={sourceAmountNum}
          onAddItem={handleAddItem}
          onItemChange={handleItemChange}
          onRemoveItem={handleRemoveItem}
          onExitMultiMode={handleExitMultiMode}
        />
      )}

      {isMultiMode && <ExpenseMemoField memo={memo} memoError={memoError} onMemoChange={setMemo} />}

      <WeekDaySelector
        selectedDate={date}
        weekEndDate={weekEndDate}
        weekStartDate={weekStartDate}
        onSelectDate={setDate}
      />

      {!isMultiMode && <ExpenseEntryFavoriteActions favorites={favorites} />}
      <ExpenseEntryFavoriteMessage favorites={favorites} />

      <ExpenseFormActions
        isMultiMode={isMultiMode}
        isOverExceeded={isOverExceeded}
        isSubmitting={status === "submitting"}
        isUndoInProgress={isUndoInProgress}
        onEnterMultiMode={handleEnterMultiMode}
      />
    </Stack>
  );
}

/** 支出入力の確認・お気に入りダイアログを表示する。 */
export function ExpenseEntryWorkbenchDialogs({
  favorites,
  props,
}: {
  favorites: Favorites;
  props: ExpenseEntryWorkbenchProps;
}) {
  return (
    <>
      <ConfirmDifferenceDialog
        onCancel={props.handleCancelConfirm}
        onConfirm={props.handleConfirmSave}
        open={props.showConfirmDialog}
        pendingDifference={props.pendingDifference}
      />

      <EntryFavoritesDialog
        categoryNames={new Map(props.categories.map((category) => [category._id, category.name]))}
        open={favorites.favoritesOpen}
        onApply={favorites.applyFavorite}
        onClose={favorites.closeFavorites}
      />

      <ExitMultiModeDialog
        onCancel={props.handleCancelExitMultiMode}
        onConfirm={props.handleConfirmExitMultiMode}
        open={props.showExitMultiConfirm}
      />
    </>
  );
}

/** 支出入力の成功通知を表示する。 */
export function ExpenseEntrySuccessSnackbar({ props }: { props: ExpenseEntryWorkbenchProps }) {
  const undo = props.snackbar.undo;
  const keepOpen = props.snackbar.severity === "error" || undo?.status === "pending";
  return (
    <Snackbar
      key={props.saveCount}
      anchorOrigin={{ vertical: "top", horizontal: "center" }}
      autoHideDuration={keepOpen ? null : 6000}
      onClose={props.handleSnackbarClose}
      open={props.snackbar.open}
      sx={{
        left: "50%",
        right: "auto",
        top: "calc(8px + env(safe-area-inset-top))",
        transform: "translateX(-50%)",
        width: { xs: "calc(100% - 24px)", sm: "min(560px, calc(100% - 48px))" },
      }}
    >
      <Alert
        action={
          <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
            {undo && (
              <Button
                color="inherit"
                disableRipple
                disabled={undo.status !== "idle"}
                onClick={() => void props.handleUndoSavedExpense()}
                size="small"
                sx={{ minHeight: designTokens.size.buttonMinHeightSp, ...focusVisibleOutlineSx }}
                type="button"
              >
                元に戻す
              </Button>
            )}
            <IconButton
              aria-label="閉じる"
              color="inherit"
              disableRipple
              onClick={props.handleSnackbarClose}
              size="small"
              sx={{
                ...focusVisibleOutlineSx,
                minHeight: designTokens.size.buttonMinHeightSp,
                minWidth: designTokens.size.buttonMinHeightSp,
              }}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </Stack>
        }
        severity={props.snackbar.severity}
        sx={{ overflowWrap: "anywhere", width: "100%" }}
        variant="filled"
      >
        {props.snackbar.message}
      </Alert>
    </Snackbar>
  );
}
