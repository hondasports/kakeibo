import { api } from "../../../../convex/_generated/api";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery_experimental } from "convex/react";
import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { formatYearLabel } from "../../../../lib/domain/common/year";
import { designTokens } from "../../../designTokens";
import { WeekNavigator } from "../../week";
import { HistoryNavigation } from "../../summary-shared/components/HistoryNavigation";
import { SummarySectionErrorBoundary } from "../../summary-shared/components/SummarySectionErrorBoundary";
import { WeeklySummaryPanel } from "../components/WeeklySummaryPanel";
import { receiptItemToEntryPrefill } from "../../summary-shared/lib/receiptToEntryPrefill";
import { useWeeklyBulkSelection } from "../hooks/useWeeklyBulkSelection";
import { SuzumemoLoadingState } from "../../ui";
import { useWeeklyRecordActions } from "../hooks/useWeeklyRecordActions";
import { useWeeklySummaryData } from "../hooks/useWeeklySummaryData";
import {
  WeeklyBulkRecordDialogs,
  WeeklyCategoryLoadError,
  WeeklyDeleteErrorAlert,
  WeeklyEntryRecordDialogs,
  WeeklySaveMessageSnackbar,
} from "./WeeklySummarySectionParts";
import {
  addWeeks,
  getCurrentWeekStartDate,
  getWeekEndDate,
  isFutureWeek,
  normalizeWeekStartDate,
} from "../../week";
import { CURRENT_WEEK_INPUT_PATH } from "../../../../lib/domain/common/appRoutes";

type WeeklySummarySectionProps = {
  currentWeekStartDate: string;
  weekStartDate: string;
  weeklyStartDay: number;
  onRetry: () => void;
};

function resolveLatestRecordWeekStartDate(
  latestRecordDate: string | null | undefined,
  weeklyStartDay: number,
  currentWeekStartDate: string,
): string | null {
  if (latestRecordDate == null) {
    return null;
  }
  const latestRecordWeekStartDate = normalizeWeekStartDate(latestRecordDate, weeklyStartDay);
  if (latestRecordWeekStartDate === null) {
    return null;
  }
  return isFutureWeek(latestRecordWeekStartDate, currentWeekStartDate)
    ? currentWeekStartDate
    : latestRecordWeekStartDate;
}

function WeeklySummarySection({
  currentWeekStartDate,
  weekStartDate,
  weeklyStartDay,
  onRetry,
}: WeeklySummarySectionProps) {
  const navigate = useNavigate();
  const summaryData = useWeeklySummaryData({ weekStartDate, currentWeekStartDate });
  const {
    weeklySummary,
    categoriesResult,
    categories,
    fourWeeksResult,
    weeklyExpenseTrend,
    receipts,
    latestRecordDate,
    isLatestRecordLoading,
  } = summaryData;
  const bulkSelection = useWeeklyBulkSelection(receipts, weekStartDate);
  const recordActions = useWeeklyRecordActions({ bulkSelection });
  const latestRecordWeekStartDate = resolveLatestRecordWeekStartDate(
    latestRecordDate,
    weeklyStartDay,
    currentWeekStartDate,
  );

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
      {categoriesResult.status === "error" && <WeeklyCategoryLoadError onRetry={onRetry} />}
      {recordActions.deleteError && (
        <WeeklyDeleteErrorAlert
          error={recordActions.deleteError}
          onClose={() => recordActions.setDeleteError("")}
        />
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
        currentWeekStartDate={currentWeekStartDate}
        latestRecordWeekStartDate={latestRecordWeekStartDate}
        isLatestRecordLoading={isLatestRecordLoading}
        onCopyReceipt={(receipt) =>
          navigate(CURRENT_WEEK_INPUT_PATH, {
            state: { prefill: receiptItemToEntryPrefill(receipt) },
          })
        }
        onDeleteReceipt={recordActions.setDeletingReceipt}
        onEditReceipt={recordActions.setEditingReceipt}
        isSelected={bulkSelection.isSelected}
        limitMessage={bulkSelection.limitMessage}
        previewCategory={recordActions.previewCategory}
        saving={recordActions.bulkSaving}
        selectedCount={bulkSelection.selectedCount}
        selectionEnabled
        onBulkChangeCategory={() => recordActions.setBulkCategoryOpen(true)}
        onBulkDelete={() => recordActions.setBulkDeleteOpen(true)}
        onClearSelection={bulkSelection.clearSelection}
        onDeselectVisible={bulkSelection.deselectVisible}
        onSelectVisible={bulkSelection.selectVisible}
        onToggleSelection={recordActions.bulkSaving ? undefined : bulkSelection.toggleReceipt}
      />

      <WeeklyEntryRecordDialogs categories={categories} recordActions={recordActions} />
      <WeeklyBulkRecordDialogs
        bulkSelection={bulkSelection}
        categories={categories}
        recordActions={recordActions}
      />
      <WeeklySaveMessageSnackbar recordActions={recordActions} />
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
        <Stack className="summary-header" direction="row">
          <Box
            alt=""
            className="summary-header-icon"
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
          sx={{
            alignSelf: { xs: "stretch", sm: "flex-start" },
            minHeight: designTokens.size.buttonMinHeightSp,
          }}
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
            weeklyStartDay={weeklyStartDay}
            onRetry={() => setSectionRetryKey((key) => key + 1)}
          />
        </SummarySectionErrorBoundary>
      </Stack>
    </Box>
  );
}
