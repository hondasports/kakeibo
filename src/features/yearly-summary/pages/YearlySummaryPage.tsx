import { api } from "../../../../convex/_generated/api";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQuery_experimental } from "convex/react";
import { Box, Stack, Typography } from "@mui/material";
import { getCurrentMonth } from "../../../../lib/domain/common/month";
import { getYearMonths } from "../../../../lib/domain/common/year";
import { CategoryBreakdownCard } from "../../summary-shared/components/CategoryBreakdownCard";
import { HistoryNavigation } from "../../summary-shared/components/HistoryNavigation";
import { SummarySectionErrorBoundary } from "../../summary-shared/components/SummarySectionErrorBoundary";
import { QuietInteractionThemeProvider } from "../../ui";
import { getCurrentWeekStartDate } from "../../week";
import { YearlyMetrics } from "../components/YearlyMetrics";
import { YearlyMonthList } from "../components/YearlyMonthList";
import { YearNavigator } from "../components/YearNavigator";
import { YearlyTrendChart } from "../components/YearlyTrendChart";
import { addYears, getCurrentYear, isFutureYear, normalizeYear } from "../lib/yearNavigation";
import { buildYearlyTrendChartData, type YearlyChartMode } from "../utils/yearlyTrendChartData";

function YearlySummarySection({ year }: { year: string }) {
  const [chartMode, setChartMode] = useState<YearlyChartMode>("balance");
  const yearlySummary = useQuery(api.receipts.summaries.getYearSummary, { year });
  const isSummaryLoading = yearlySummary === undefined;
  const summary = yearlySummary ?? {
    byCategory: [],
    count: 0,
    incomeCount: 0,
    months: [],
    netAmountYen: 0,
    totalAmountYen: 0,
    totalIncomeYen: 0,
    year,
  };
  const chartData = useMemo(
    () => (yearlySummary ? buildYearlyTrendChartData(yearlySummary) : undefined),
    [yearlySummary],
  );
  const monthRows = useMemo(() => {
    const summaryByMonth = new Map(summary.months.map((month) => [month.month, month]));
    return getYearMonths(year).map((month) => {
      const monthSummary = summaryByMonth.get(month);
      return {
        month,
        totalAmountYen: monthSummary?.totalAmountYen ?? 0,
        totalIncomeYen: monthSummary?.totalIncomeYen ?? 0,
      };
    });
  }, [summary.months, year]);

  return (
    <>
      <YearlyMetrics
        isLoading={isSummaryLoading}
        netAmountYen={summary.netAmountYen}
        totalAmountYen={summary.totalAmountYen}
        totalIncomeYen={summary.totalIncomeYen}
      />

      <YearlyMonthList isLoading={isSummaryLoading} months={monthRows} />

      <YearlyTrendChart
        chartData={chartData}
        isLoading={isSummaryLoading}
        mode={chartMode}
        onModeChange={setChartMode}
      />

      <CategoryBreakdownCard
        byCategory={summary.byCategory}
        count={summary.count}
        emptyMessage="この年の支出はまだありません"
        isLoading={isSummaryLoading}
        showPercentage
        surface="flat"
        title="年間の支出カテゴリ"
        totalAmountYen={summary.totalAmountYen}
      />
    </>
  );
}

export function YearlySummaryPage() {
  const { year: rawYear } = useParams<{ year: string }>();
  const navigate = useNavigate();
  const currentYear = getCurrentYear();
  const normalizedYear = rawYear ? normalizeYear(rawYear) : null;
  const year =
    normalizedYear !== null && !isFutureYear(normalizedYear, currentYear)
      ? normalizedYear
      : currentYear;

  const userProfileResult = useQuery_experimental({
    query: api.users.queries.getUserProfile,
    args: {},
  });
  const userProfile = userProfileResult.status === "success" ? userProfileResult.data : undefined;
  const weeklyStartDay = userProfile?.weeklyStartDay;
  const monthlyPath = year === currentYear ? `/months/${getCurrentMonth()}` : `/months/${year}-01`;

  useEffect(() => {
    if (rawYear !== year) {
      navigate(`/years/${year}`, { replace: true });
    }
  }, [navigate, rawYear, year]);

  const navigateToYear = (targetYear: string) => {
    const normalizedTarget = normalizeYear(targetYear);
    const safeTarget =
      normalizedTarget !== null && !isFutureYear(normalizedTarget, currentYear)
        ? normalizedTarget
        : currentYear;
    navigate(`/years/${safeTarget}`);
  };

  return (
    <QuietInteractionThemeProvider>
      <Box className="app-main">
        <Stack spacing={3}>
          <HistoryNavigation
            monthlyPath={monthlyPath}
            searchPath="/search"
            weeklyPath={`/weeks/${getCurrentWeekStartDate(weeklyStartDay)}`}
          />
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
              年次サマリー
            </Typography>
          </Stack>

          <YearNavigator
            currentYear={currentYear}
            onCurrentYear={() => navigateToYear(currentYear)}
            onNextYear={() => navigateToYear(addYears(year, 1))}
            onPreviousYear={() => navigateToYear(addYears(year, -1))}
            onYearChange={navigateToYear}
            year={year}
          />

          <SummarySectionErrorBoundary message="年次サマリーを読み込めませんでした。">
            <YearlySummarySection year={year} />
          </SummarySectionErrorBoundary>
        </Stack>
      </Box>
    </QuietInteractionThemeProvider>
  );
}
