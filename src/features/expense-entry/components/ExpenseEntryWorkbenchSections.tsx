import { Alert, Button, Stack } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx, SaveFeedbackLine } from "../../ui";
import { ConfirmDifferenceDialog } from "./ConfirmDifferenceDialog";
import { EntryFavoritesDialog } from "./EntryFavoritesDialog";
import { ExpenseEntryFavoriteChipsRow } from "./ExpenseEntryFavoriteChipsRow";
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

/** 単一入力時のお気に入り保存操作を控えめに表示する。 */
export function ExpenseEntryFavoriteActions({ favorites }: { favorites: Favorites }) {
  return (
    <Button
      disabled={!favorites.canSaveFavorite}
      onClick={() => void favorites.handleSaveFavorite()}
      size="small"
      sx={{
        alignSelf: "flex-start",
        minHeight: designTokens.size.buttonMinHeightSp,
        ...focusVisibleOutlineSx,
      }}
      type="button"
      variant="text"
    >
      お気に入りに保存
    </Button>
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

      {!isMultiMode && (
        <ExpenseEntryFavoriteChipsRow
          favorites={favorites.favorites}
          onApply={favorites.applyFavorite}
          onOpenDialog={favorites.openFavorites}
        />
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
        feedback={<ExpenseEntrySaveFeedback props={props} />}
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
        favorites={favorites.favorites}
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

/** 支出保存の結果を保存ボタンの近くへ表示する。 */
export function ExpenseEntrySaveFeedback({ props }: { props: ExpenseEntryWorkbenchProps }) {
  if (!props.saveFeedback.open) return null;

  const undo = props.saveFeedback.undo;
  const keepOpen = props.saveFeedback.severity === "error" || undo?.status === "pending";
  return (
    <SaveFeedbackLine
      action={
        undo ? (
          <Button
            color="inherit"
            disabled={undo.status !== "idle"}
            onClick={() => void props.handleUndoSavedExpense()}
            size="small"
            sx={{ minHeight: designTokens.size.buttonMinHeightSp, ...focusVisibleOutlineSx }}
            type="button"
          >
            元に戻す
          </Button>
        ) : undefined
      }
      autoHideDuration={keepOpen ? undefined : 6000}
      message={props.saveFeedback.message}
      onClose={() => props.handleSaveFeedbackClose()}
      resetKey={props.saveCount}
      severity={props.saveFeedback.severity}
    />
  );
}
