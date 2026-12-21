import { api } from "../../../../convex/_generated/api";
import { useQuery } from "convex/react";
import { motion, useReducedMotion } from "framer-motion";
import { Alert, Box, Button, Stack, Typography, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { designTokens } from "../../../designTokens";
import {
  addWeeks,
  buildWeekBandDays,
  getWeekEndDate,
  useJapanToday,
  useRefreshWeekSessionOnDayChange,
  WEEK_SESSION_LOAD_ERROR_MESSAGE,
  WeekNavigator,
  WeekWeatherBand,
  type WeekBandDay,
} from "../../week";
import { CategoryBreakdownCard } from "../../summary-shared/components/CategoryBreakdownCard";
import { SummarySectionErrorBoundary } from "../../summary-shared/components/SummarySectionErrorBoundary";
import { SuzumemoLoadingState } from "../../ui";
import { DashboardInputPanel } from "../components/DashboardInputPanel";
import { DashboardMonthlySummaryLink } from "../components/DashboardMonthlySummaryLink";
import { DashboardYearlySummaryLink } from "../components/DashboardYearlySummaryLink";
import { DashboardPeriodRow } from "../components/DashboardPeriodRow";
import { DashboardSummaryLink } from "../components/DashboardSummaryLink";
import { DashboardSummaryRow } from "../components/DashboardSummaryRow";
import { DashboardWeekOverview } from "../components/DashboardWeekOverview";
import { useWeekSession, type WeekSession } from "../hooks/useWeekSession";
import { CURRENT_WEEK_INPUT_PATH } from "../../../../lib/domain/common/appRoutes";
import { getCurrentMonth } from "../../../../lib/domain/common/month";
import { getCurrentYear } from "../../../../lib/domain/common/year";

const weekFlipTransition = {
  duration: designTokens.motion.duration.medium / 1000,
  ease: designTokens.motion.easing.standard,
};

function DashboardWeekFlip({ children }: { children: ReactNode }) {
  const shouldReduceMotion = useReducedMotion();

  if (shouldReduceMotion) {
    return (
      <Box data-week-flip-motion="none">
        <Stack spacing={1}>{children}</Stack>
      </Box>
    );
  }

  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      data-week-flip-motion="fill"
      initial={{ opacity: 0, y: 6 }}
      transition={weekFlipTransition}
    >
      <Stack spacing={1}>{children}</Stack>
    </motion.div>
  );
}

function DashboardSummarySection({
  currentMonth,
  currentYear,
  isCompact,
  today,
  weekSession,
}: {
  currentMonth: string;
  currentYear: string;
  isCompact: boolean;
  today: string;
  weekSession: WeekSession;
}) {
  const currentWeekStartDate = weekSession.weekStartDate;
  const [viewedWeekStartDate, setViewedWeekStartDate] = useState(currentWeekStartDate);
  const isViewingCurrentWeek = viewedWeekStartDate === currentWeekStartDate;
  const viewedWeekEndDate = isViewingCurrentWeek
    ? weekSession.weekEndDate
    : getWeekEndDate(viewedWeekStartDate);
  const navigate = useNavigate();

  const currentSummary = useQuery(api.receipts.summaries.getWeekSummaryWithCategories, {
    weekStartDate: currentWeekStartDate,
  });
  const pastWeekSummary = useQuery(
    api.receipts.summaries.getWeekSummaryWithCategories,
    isViewingCurrentWeek ? "skip" : { weekStartDate: viewedWeekStartDate },
  );
  const displayedSummary = isViewingCurrentWeek ? currentSummary : pastWeekSummary;
  const isDisplayedSummaryLoading = displayedSummary === undefined;

  const displayedCount = displayedSummary?.count ?? 0;
  const displayedIncomeCount = displayedSummary?.incomeCount ?? 0;
  const displayedHasAnyRecord = displayedCount + displayedIncomeCount > 0;
  const displayedTotalAmountYen = displayedSummary?.totalAmountYen ?? 0;
  const displayedPrevWeekTotalAmountYen = displayedSummary?.prevWeekTotalAmountYen ?? null;

  const isCurrentSummaryLoading = currentSummary === undefined;
  const currentCount = currentSummary?.count ?? 0;
  const currentIncomeCount = currentSummary?.incomeCount ?? 0;
  const currentHasAnyRecord = currentCount + currentIncomeCount > 0;
  const currentTotalAmountYen = currentSummary?.totalAmountYen ?? 0;
  const currentTotalIncomeYen = currentSummary?.totalIncomeYen ?? 0;
  const currentPrevWeekTotalAmountYen = currentSummary?.prevWeekTotalAmountYen ?? null;
  const currentByCategory = currentSummary?.byCategory ?? [];
  const hasNoRecordsThisWeek = !isCurrentSummaryLoading && !currentHasAnyRecord;

  const shouldLoadLatestRecordDate =
    isViewingCurrentWeek && !isCurrentSummaryLoading && !currentHasAnyRecord;
  const latestRecordDate = useQuery(
    api.receipts.summaries.getLatestRecordDate,
    shouldLoadLatestRecordDate ? {} : "skip",
  );
  const isOverviewLoading =
    isDisplayedSummaryLoading || (shouldLoadLatestRecordDate && latestRecordDate === undefined);

  const bandDays = buildWeekBandDays({
    weekStartDate: viewedWeekStartDate,
    weekEndDate: viewedWeekEndDate,
    today,
    expenses: displayedSummary?.receipts ?? [],
  });
  const handleDaySelect = (day: WeekBandDay) => {
    if (day.isFuture || day.isoDate < viewedWeekStartDate || day.isoDate > viewedWeekEndDate) {
      return;
    }
    navigate(CURRENT_WEEK_INPUT_PATH, { state: { initialEntryDate: day.isoDate } });
  };

  const goToPreviousWeek = () => {
    setViewedWeekStartDate((weekStartDate) => addWeeks(weekStartDate, -1));
  };
  const goToNextWeek = () => {
    setViewedWeekStartDate((weekStartDate) => {
      const nextWeekStartDate = addWeeks(weekStartDate, 1);
      return nextWeekStartDate > currentWeekStartDate ? currentWeekStartDate : nextWeekStartDate;
    });
  };
  const goToCurrentWeek = () => {
    setViewedWeekStartDate(currentWeekStartDate);
  };

  const weekOverview = (
    <DashboardWeekOverview
      count={displayedCount}
      currentTotalAmountYen={displayedTotalAmountYen}
      hasAnyRecord={displayedHasAnyRecord}
      isCurrentWeek={isViewingCurrentWeek}
      isLoading={isOverviewLoading}
      latestRecordDate={latestRecordDate ?? null}
      prevWeekTotalAmountYen={displayedPrevWeekTotalAmountYen}
      today={today}
    />
  );

  return (
    <Stack spacing={{ xs: 2, md: 2.5 }}>
      <Stack spacing={1}>
        <WeekNavigator
          compactOnMobile={isCompact}
          isCurrentWeek={isViewingCurrentWeek}
          onCurrentWeek={goToCurrentWeek}
          onNextWeek={goToNextWeek}
          onPreviousWeek={goToPreviousWeek}
          weekEndDate={viewedWeekEndDate}
          weekStartDate={viewedWeekStartDate}
        />
        <DashboardWeekFlip key={viewedWeekStartDate}>
          <WeekWeatherBand
            ariaLabel={isViewingCurrentWeek ? "今週の記録" : "表示中の週の記録"}
            days={bandDays}
            dayAction="input"
            isLoading={isDisplayedSummaryLoading}
            showTotals={!isCompact}
            onDaySelect={handleDaySelect}
          />
          {weekOverview}
        </DashboardWeekFlip>
      </Stack>

      <DashboardInputPanel isLoading={isCurrentSummaryLoading} />

      {!hasNoRecordsThisWeek && (
        <>
          <DashboardSummaryRow
            count={currentCount}
            currentTotalAmountYen={currentTotalAmountYen}
            totalIncomeYen={currentTotalIncomeYen}
            isLoading={isCurrentSummaryLoading}
            prevWeekTotalAmountYen={currentPrevWeekTotalAmountYen}
          />

          <Box
            aria-label="期間サマリーへの導線"
            component="nav"
            sx={{
              alignItems: { xs: "stretch", sm: "center" },
              display: "flex",
              flexDirection: { xs: "column", sm: "row" },
              flexWrap: "wrap",
              gap: { xs: 0.5, sm: 1.5 },
            }}
          >
            <DashboardSummaryLink weekStartDate={currentWeekStartDate} />
            <DashboardMonthlySummaryLink month={currentMonth} />
            <DashboardYearlySummaryLink year={currentYear} />
          </Box>

          <CategoryBreakdownCard
            byCategory={currentByCategory}
            count={currentCount}
            emptyMessage="まだ記録がありません"
            isLoading={isCurrentSummaryLoading}
            showPercentage
            title="支出カテゴリ"
            totalAmountYen={currentTotalAmountYen}
          />
        </>
      )}
    </Stack>
  );
}

export function DashboardPage() {
  const {
    weekSession,
    sessionError,
    retrySession,
    isLoading: isWeekSessionLoading,
  } = useWeekSession();
  const today = useJapanToday();
  const theme = useTheme();
  const isCompact = !useMediaQuery(theme.breakpoints.up("md"));
  const currentMonth = getCurrentMonth();
  const currentYear = getCurrentYear();

  useRefreshWeekSessionOnDayChange(today, weekSession, retrySession, isWeekSessionLoading);

  if (!weekSession && !sessionError) {
    return (
      <SuzumemoLoadingState
        label="データを読み込み中"
        message="今週のセッションを準備しています…"
        variant="page"
      />
    );
  }

  if (sessionError || !weekSession) {
    return (
      <Box className="app-main">
        <Alert
          action={
            <Button color="inherit" onClick={retrySession} size="small">
              再試行
            </Button>
          }
          severity="error"
          variant="outlined"
        >
          {sessionError || WEEK_SESSION_LOAD_ERROR_MESSAGE}
        </Alert>
      </Box>
    );
  }

  const title = isCompact ? (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
      <Box alt="" component="img" src="/suzumemo-app-icon.svg" sx={{ height: 28, width: 28 }} />
      <Typography component="h1" variant="h5">
        今週のダッシュボード
      </Typography>
    </Stack>
  ) : (
    <Typography component="h1" variant="h4">
      今週のダッシュボード
    </Typography>
  );

  return (
    <Box className="app-main">
      <Stack spacing={{ xs: 2, md: 3 }}>
        <Stack
          direction={isCompact ? "column" : "row"}
          spacing={isCompact ? 0.5 : 2}
          sx={{
            alignItems: isCompact ? "flex-start" : "baseline",
            justifyContent: "space-between",
          }}
        >
          {title}
          <DashboardPeriodRow
            weekEndDate={weekSession.weekEndDate}
            weekStartDate={weekSession.weekStartDate}
          />
        </Stack>

        <SummarySectionErrorBoundary message="今週のサマリーを読み込めませんでした。">
          <DashboardSummarySection
            key={weekSession.weekStartDate}
            currentMonth={currentMonth}
            currentYear={currentYear}
            isCompact={isCompact}
            today={today}
            weekSession={weekSession}
          />
        </SummarySectionErrorBoundary>
      </Stack>
    </Box>
  );
}
