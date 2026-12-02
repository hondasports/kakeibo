import { api } from "../../../../convex/_generated/api";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery_experimental } from "convex/react";
import { Alert, Box, Button, Snackbar, Stack, Typography } from "@mui/material";
import { formatYearLabel } from "../../../../lib/domain/common/year";
import { WeekNavigator } from "../../week";
import { HistoryNavigation } from "../../app-shell";
import { SummarySectionErrorBoundary } from "../../summary-shared/components/SummarySectionErrorBoundary";
import { WeeklySummaryPanel } from "../components/WeeklySummaryPanel";
import { receiptItemToEntryPrefill } from "../../summary-shared/lib/receiptToEntryPrefill";
import { ExpenseBulkCategoryDialog } from "../../summary-shared/components/ExpenseBulkCategoryDialog";
import { ExpenseBulkDeleteDialog } from "../../summary-shared/components/ExpenseBulkDeleteDialog";
import { ExpenseEntryDeleteDialog } from "../../summary-shared/components/ExpenseEntryDeleteDialog";
import { ExpenseEntryEditDialog } from "../../summary-shared/components/ExpenseEntryEditDialog";
import { useWeeklyBulkSelection } from "../hooks/useWeeklyBulkSelection";
import { SuzumemoLoadingState } from "../../ui";
import { useWeeklyRecordActions } from "../hooks/useWeeklyRecordActions";
import { useWeeklySummaryData } from "../hooks/useWeeklySummaryData";
import {
  addWeeks,
  getCurrentWeekStartDate,
  getWeekEndDate,
  isFutureWeek,
  normalizeWeekStartDate,
} from "../../week";

type WeeklySummarySectionProps = {
  currentWeekStartDate: string;
  weekStartDate: string;
  onRetry: () => void;
};

function WeeklySummarySection({
  currentWeekStartDate,
  weekStartDate,
  onRetry,
}: WeeklySummarySectionProps) {
  const navigate = useNavigate();
  const { weeklySummary, categoriesResult, categories, fourWeeksResult, weeklyExpenseTrend } =
    useWeeklySummaryData({ weekStartDate, currentWeekStartDate });
  const bulkSelection = useWeeklyBulkSelection(
    weeklySummary && Array.isArray(weeklySummary.receipts) ? weeklySummary.receipts : [],
    weekStartDate,
  );
  const {
    editingReceipt,
    setEditingReceipt,
    deletingReceipt,
    setDeletingReceipt,
    deleteSaving,
    deleteError,
    setDeleteError,
    saveMessage,
    setSaveMessage,
    bulkCategoryOpen,
    setBulkCategoryOpen,
    bulkDeleteOpen,
    setBulkDeleteOpen,
    bulkSaving,
    previewCategory,
    setPreviewCategory,
    handleConfirmDelete,
    handleBulkChangeCategory,
    handleBulkDelete,
  } = useWeeklyRecordActions({ bulkSelection });

  if (weeklySummary === undefined) {
    return (
      <SuzumemoLoadingState
        label="データを読み込み中"
        message="週次サマリーを読み込んでいます…"
        variant="page"
      />
    );
  }

  if (weeklySummary === null) {
    return (
      <Alert severity="error" variant="outlined">
        週次サマリーの読み込みに失敗しました。
      </Alert>
    );
  }

  return (
    <>
      {categoriesResult.status === "error" && (
        <Stack spacing={1.5}>
          <Alert severity="error" variant="outlined">
            カテゴリを読み込めませんでした。カテゴリの変更はできません。
          </Alert>
          <Button onClick={onRetry} sx={{ alignSelf: "flex-start" }} variant="outlined">
            再試行
          </Button>
        </Stack>
      )}
      {deleteError && (
        <Alert severity="error" variant="outlined" onClose={() => setDeleteError("")}>
          {deleteError}
        </Alert>
      )}

      <WeeklySummaryPanel
        count={weeklySummary.count}
        totalAmountYen={weeklySummary.totalAmountYen}
        totalIncomeYen={weeklySummary.totalIncomeYen}
        incomeCount={weeklySummary.incomeCount}
        byCategory={weeklySummary.byCategory}
        prevWeekTotalAmountYen={weeklySummary.prevWeekTotalAmountYen ?? null}
        receipts={weeklySummary.receipts}
        incomes={weeklySummary.incomes}
        isLoading={false}
        weekStartDate={weekStartDate}
        weeklyExpenseTrend={weeklyExpenseTrend}
        fourWeeksStatus={fourWeeksResult.status}
        onTrendRetry={onRetry}
        onCopyReceipt={(receipt) =>
          navigate("/weeks/current/input", {
            state: { prefill: receiptItemToEntryPrefill(receipt) },
          })
        }
        onDeleteReceipt={setDeletingReceipt}
        onEditReceipt={setEditingReceipt}
        isSelected={bulkSelection.isSelected}
        limitMessage={bulkSelection.limitMessage}
        previewCategory={previewCategory}
        saving={bulkSaving}
        selectedCount={bulkSelection.selectedCount}
        selectionEnabled
        onBulkChangeCategory={() => setBulkCategoryOpen(true)}
        onBulkDelete={() => setBulkDeleteOpen(true)}
        onClearSelection={bulkSelection.clearSelection}
        onDeselectVisible={bulkSelection.deselectVisible}
        onSelectVisible={bulkSelection.selectVisible}
        onToggleSelection={bulkSaving ? undefined : bulkSelection.toggleReceipt}
      />

      <ExpenseEntryEditDialog
        categories={categories}
        open={editingReceipt !== null}
        receipt={editingReceipt}
        onClose={() => setEditingReceipt(null)}
        onSaved={() => setSaveMessage("変更を保存しました。")}
      />

      <ExpenseEntryDeleteDialog
        open={deletingReceipt !== null}
        saving={deleteSaving}
        onCancel={() => setDeletingReceipt(null)}
        onConfirm={() => void handleConfirmDelete()}
      />

      <ExpenseBulkCategoryDialog
        categories={categories}
        open={bulkCategoryOpen}
        saving={bulkSaving}
        selectedReceipts={bulkSelection.selectedReceipts}
        onCancel={() => {
          setBulkCategoryOpen(false);
          setPreviewCategory(null);
        }}
        onConfirm={(categoryId) => void handleBulkChangeCategory(categoryId)}
        onPreviewCategory={setPreviewCategory}
      />

      <ExpenseBulkDeleteDialog
        open={bulkDeleteOpen}
        saving={bulkSaving}
        selectedCount={bulkSelection.selectedCount}
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={() => void handleBulkDelete()}
      />

      <Snackbar
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        autoHideDuration={3000}
        message={saveMessage}
        onClose={() => setSaveMessage("")}
        open={saveMessage.length > 0}
      />
    </>
  );
}

export function SummaryPage() {
  const { weekStartDate: rawWeekStartDate } = useParams<{ weekStartDate: string }>();
  const navigate = useNavigate();
  const [sectionRetryKey, setSectionRetryKey] = useState(0);

  const userProfileResult = useQuery_experimental({
    query: api.users.queries.getUserProfile,
    args: {},
  });
  const userProfile = userProfileResult.status === "success" ? userProfileResult.data : undefined;

  const weeklyStartDay = userProfile?.weeklyStartDay ?? 1;
  const currentWeekStartDate = getCurrentWeekStartDate(weeklyStartDay);

  const normalized = rawWeekStartDate
    ? normalizeWeekStartDate(rawWeekStartDate, weeklyStartDay)
    : null;
  const weekStartDate =
    normalized !== null && !isFutureWeek(normalized, currentWeekStartDate)
      ? normalized
      : currentWeekStartDate;

  const weekEndDate = getWeekEndDate(weekStartDate);
  const isCurrentWeek = weekStartDate === currentWeekStartDate;
  const summaryMonth = weekStartDate.slice(0, 7);
  const summaryYear = weekStartDate.slice(0, 4);
  const historyNavigation = (
    <HistoryNavigation
      monthlyPath={`/months/${summaryMonth}`}
      searchPath="/search"
      weeklyPath={`/weeks/${weekStartDate}`}
    />
  );

  const profileReady = userProfileResult.status !== "pending";

  useEffect(() => {
    if (profileReady && rawWeekStartDate && weekStartDate !== rawWeekStartDate) {
      navigate(`/weeks/${weekStartDate}`, { replace: true });
    }
  }, [rawWeekStartDate, profileReady, weekStartDate, navigate]);

  const navigateToWeek = (newWeekStartDate: string) => {
    const norm = normalizeWeekStartDate(newWeekStartDate, weeklyStartDay) ?? currentWeekStartDate;
    const target = isFutureWeek(norm, currentWeekStartDate) ? currentWeekStartDate : norm;
    navigate(`/weeks/${target}`);
  };

  if (!profileReady) {
    return (
      <Box className="app-main">
        <Stack spacing={3}>
          {historyNavigation}
          <SuzumemoLoadingState
            label="データを読み込み中"
            message="週次サマリーを読み込んでいます…"
            variant="page"
          />
        </Stack>
      </Box>
    );
  }

  return (
    <Box className="app-main">
      <Stack spacing={3}>
        {historyNavigation}
        <Stack className="weekly-summary-header" direction="row">
          <Box
            alt=""
            className="weekly-summary-header-icon"
            component="img"
            height={32}
            src="/suzumemo-app-icon.svg"
            width={32}
          />
          <Typography component="h1" variant="h4">
            週次サマリー
          </Typography>
        </Stack>

        <WeekNavigator
          compactOnMobile
          weekStartDate={weekStartDate}
          weekEndDate={weekEndDate}
          isCurrentWeek={isCurrentWeek}
          onPreviousWeek={() => navigateToWeek(addWeeks(weekStartDate, -1))}
          onNextWeek={() => navigateToWeek(addWeeks(weekStartDate, 1))}
        />

        <Button
          component={Link}
          endIcon={<ChevronRightIcon />}
          sx={{ alignSelf: { xs: "stretch", sm: "flex-start" }, minHeight: 44 }}
          to={`/years/${summaryYear}`}
          variant="outlined"
        >
          {formatYearLabel(summaryYear)}の年次サマリーを見る
        </Button>

        <SummarySectionErrorBoundary message="週次サマリーを読み込めませんでした。">
          <WeeklySummarySection
            key={sectionRetryKey}
            currentWeekStartDate={currentWeekStartDate}
            weekStartDate={weekStartDate}
            onRetry={() => setSectionRetryKey((key) => key + 1)}
          />
        </SummarySectionErrorBoundary>
      </Stack>
    </Box>
  );
}
