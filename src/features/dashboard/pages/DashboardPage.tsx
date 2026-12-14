import { api } from "../../../../convex/_generated/api";
import { useEffect, useRef } from "react";
import { useQuery } from "convex/react";
import { Alert, Box, Button, Skeleton, Stack, Typography, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import {
  buildWeekBandDays,
  isTodayOutsideWeek,
  useJapanToday,
  WEEK_SESSION_LOAD_ERROR_MESSAGE,
  WeekWeatherBand,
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
import { WeekComparisonChart } from "../components/WeekComparisonChart";
import { useWeekSession, type WeekSession } from "../hooks/useWeekSession";
import { getCurrentMonth } from "../../../../lib/domain/common/month";
import { getCurrentYear } from "../../../../lib/domain/common/year";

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
  const summary = useQuery(api.receipts.summaries.getWeekSummaryWithCategories, {
    weekStartDate: weekSession.weekStartDate,
  });

  const { weekEndDate, weekStartDate, status } = weekSession;
  const isLoading = summary === undefined;
  const count = summary?.count ?? 0;
  const totalAmountYen = summary?.totalAmountYen ?? 0;
  const totalIncomeYen = summary?.totalIncomeYen ?? 0;
  const prevWeekTotalAmountYen = summary?.prevWeekTotalAmountYen ?? null;
  const byCategory = summary?.byCategory ?? [];
  const bandDays = summary
    ? buildWeekBandDays({
        weekStartDate,
        weekEndDate,
        today,
        expenses: summary.receipts,
      })
    : null;

  return (
    <Stack spacing={{ xs: 2, md: 2.5 }}>
      {bandDays ? (
        <WeekWeatherBand days={bandDays} showTotals={!isCompact} />
      ) : (
        <Skeleton
          aria-label="今週の記録を読み込み中"
          height={isCompact ? 88 : 120}
          sx={{ borderRadius: 1 }}
          variant="rectangular"
        />
      )}

      <DashboardInputPanel isLoading={isLoading} status={status} weekStartDate={weekStartDate} />

      <DashboardSummaryRow
        count={count}
        currentTotalAmountYen={totalAmountYen}
        totalIncomeYen={totalIncomeYen}
        isLoading={isLoading}
        prevWeekTotalAmountYen={prevWeekTotalAmountYen}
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
        {status !== "completed" && <DashboardSummaryLink weekStartDate={weekStartDate} />}
        <DashboardMonthlySummaryLink month={currentMonth} />
        <DashboardYearlySummaryLink year={currentYear} />
      </Box>

      <WeekComparisonChart
        currentTotalAmountYen={totalAmountYen}
        isLoading={isLoading}
        prevWeekTotalAmountYen={prevWeekTotalAmountYen}
      />

      <CategoryBreakdownCard
        byCategory={byCategory}
        count={count}
        emptyMessage="まだ記録がありません"
        isLoading={isLoading}
        showPercentage
        title="支出カテゴリ"
        totalAmountYen={totalAmountYen}
      />
    </Stack>
  );
}

export function DashboardPage() {
  const { weekSession, sessionError, retrySession } = useWeekSession();
  const today = useJapanToday();
  const lastRefreshedTodayRef = useRef<string | null>(null);
  const theme = useTheme();
  const isCompact = !useMediaQuery(theme.breakpoints.up("md"));
  const currentMonth = getCurrentMonth();
  const currentYear = getCurrentYear();

  useEffect(() => {
    if (!weekSession) return;
    if (!isTodayOutsideWeek(today, weekSession)) {
      lastRefreshedTodayRef.current = null;
      return;
    }
    if (lastRefreshedTodayRef.current === today) return;
    lastRefreshedTodayRef.current = today;
    retrySession();
  }, [today, weekSession, retrySession]);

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
