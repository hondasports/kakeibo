import { api } from "../../../../convex/_generated/api";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery_experimental } from "convex/react";
import { Box, Button, Stack, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { CategoryBreakdownCard } from "../../summary-shared/components/CategoryBreakdownCard";
import { receiptItemToEntryPrefill } from "../../summary-shared/lib/receiptToEntryPrefill";
import { HistoryNavigation } from "../../summary-shared/components/HistoryNavigation";
import { SummarySectionErrorBoundary } from "../../summary-shared/components/SummarySectionErrorBoundary";
import { focusVisibleOutlineSx, QuietInteractionThemeProvider } from "../../ui";
import { getCurrentWeekStartDate } from "../../week";
import { MonthlySpendingCalendar } from "../components/MonthlySpendingCalendar";
import { MonthNavigator } from "../components/MonthNavigator";
import { MonthlyMetricsPanel } from "../../summary-shared/components/MonthlyMetricsPanel";
import { formatYearLabel } from "../../../../lib/domain/common/year";
import {
  addMonths,
  getCurrentMonth,
  isFutureMonth,
  normalizeMonth,
} from "../../../../lib/domain/common/month";
import { isDateInMonth } from "../utils/monthlySpendingCalendar";
import { useMonthlyDateSelection } from "../hooks/useMonthlyDateSelection";
import { useMonthlyRecordActions } from "../hooks/useMonthlyRecordActions";
import { useMonthlySummaryData } from "../hooks/useMonthlySummaryData";
import {
  MonthlyCategoryLoadError,
  MonthlyDeleteErrorAlert,
  MonthlyDetailHeader,
  MonthlyEntryListCards,
  MonthlyRecordDialogs,
  MonthlySaveMessageSnackbar,
} from "./MonthlySummarySectionParts";
import { CURRENT_WEEK_INPUT_PATH } from "../../../../lib/domain/common/appRoutes";

function MonthlySummarySection({
  isCurrentMonth,
  month,
  onRetry,
  weeklyStartDay,
}: {
  isCurrentMonth: boolean;
  month: string;
  onRetry: () => void;
  weeklyStartDay?: number;
}) {
  const navigate = useNavigate();
  const summaryData = useMonthlySummaryData(month);
  const { myGroup, categoriesResult, categories, isSummaryLoading, summary } = summaryData;
  const dateSelection = useMonthlyDateSelection({
    month,
    receipts: summary.receipts,
    incomes: summary.incomes,
  });
  const recordActions = useMonthlyRecordActions();
  const { selectedDate, dateLabel, detailHeadingRef, handleDateSelect } = dateSelection;

  return (
    <>
      {categoriesResult.status === "error" && <MonthlyCategoryLoadError onRetry={onRetry} />}
      <MonthlySpendingCalendar
        expenses={summary.receipts}
        incomes={summary.incomes}
        isLoading={isSummaryLoading}
        month={month}
        onDateSelect={handleDateSelect}
        selectedDate={selectedDate}
        weeklyStartDay={weeklyStartDay}
      />

      {recordActions.deleteError && (
        <MonthlyDeleteErrorAlert
          error={recordActions.deleteError}
          onClose={() => recordActions.setDeleteError("")}
        />
      )}

      <MonthlyMetricsPanel
        dataTestId="monthly-summary-metrics"
        isLoading={isSummaryLoading}
        monthlyBudgetYen={myGroup?.monthlyBudgetYen ?? undefined}
        netAmountYen={summary.netAmountYen}
        scopeLabel={selectedDate ? "集計範囲：月全体" : undefined}
        showBudget={isCurrentMonth}
        surface="flat"
        totalAmountYen={summary.totalAmountYen}
        totalIncomeYen={summary.totalIncomeYen}
      />

      <CategoryBreakdownCard
        animated
        byCategory={summary.byCategory}
        count={summary.count}
        dataTestId="monthly-category-breakdown"
        emptyMessage="この月の支出はまだありません"
        isLoading={isSummaryLoading}
        scopeLabel={selectedDate ? "集計範囲：月全体" : undefined}
        showAmountHeader
        showPercentage
        surface="flat"
        title="支出カテゴリ"
        totalAmountYen={summary.totalAmountYen}
      />

      {selectedDate && dateLabel && (
        <MonthlyDetailHeader
          dateLabel={dateLabel}
          detailHeadingRef={detailHeadingRef}
          onShowWholeMonth={() => navigate(`/months/${month}`)}
        />
      )}

      <MonthlyEntryListCards
        dateSelection={dateSelection}
        isSummaryLoading={isSummaryLoading}
        onCopyReceipt={(receipt) =>
          navigate(CURRENT_WEEK_INPUT_PATH, {
            state: { prefill: receiptItemToEntryPrefill(receipt) },
          })
        }
        recordActions={recordActions}
      />

      <MonthlyRecordDialogs categories={categories} recordActions={recordActions} />
      <MonthlySaveMessageSnackbar recordActions={recordActions} />
    </>
  );
}

export function MonthlySummaryPage() {
  const { month: rawMonth } = useParams<{ month: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [sectionRetryKey, setSectionRetryKey] = useState(0);

  const currentMonth = getCurrentMonth();
  const normalizedMonth = rawMonth ? normalizeMonth(rawMonth) : null;
  const month =
    normalizedMonth !== null && !isFutureMonth(normalizedMonth, currentMonth)
      ? normalizedMonth
      : currentMonth;

  const userProfileResult = useQuery_experimental({
    query: api.users.queries.getUserProfile,
    args: {},
  });
  const userProfile = userProfileResult.status === "success" ? userProfileResult.data : undefined;
  const weeklyStartDay = userProfile?.weeklyStartDay;
  const dateQuery = searchParams.get("date");
  const monthlyHistoryPath =
    dateQuery !== null && isDateInMonth(dateQuery, month)
      ? `/months/${month}?date=${dateQuery}`
      : `/months/${month}`;

  useEffect(() => {
    if (rawMonth !== month) {
      navigate(`/months/${month}`, { replace: true });
    }
  }, [month, navigate, rawMonth]);

  const navigateToMonth = (targetMonth: string) => {
    const normalizedTarget = normalizeMonth(targetMonth);
    const safeTarget =
      normalizedTarget !== null && !isFutureMonth(normalizedTarget, currentMonth)
        ? normalizedTarget
        : currentMonth;
    navigate(`/months/${safeTarget}`);
  };

  return (
    <QuietInteractionThemeProvider>
      <Box className="app-main">
        <Stack spacing={3}>
          <HistoryNavigation
            monthlyPath={monthlyHistoryPath}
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
              月次サマリー
            </Typography>
          </Stack>

          <MonthNavigator
            currentMonth={currentMonth}
            month={month}
            onCurrentMonth={() => navigateToMonth(currentMonth)}
            onMonthChange={navigateToMonth}
            onNextMonth={() => navigateToMonth(addMonths(month, 1))}
            onPreviousMonth={() => navigateToMonth(addMonths(month, -1))}
          />

          <Button
            component={Link}
            sx={{
              ...focusVisibleOutlineSx,
              alignSelf: { xs: "stretch", sm: "flex-start" },
              minHeight: designTokens.size.buttonMinHeightSp,
            }}
            to={`/years/${month.slice(0, 4)}`}
            variant="outlined"
          >
            {formatYearLabel(month.slice(0, 4))}の年次サマリーを見る
          </Button>

          <SummarySectionErrorBoundary message="月次サマリーを読み込めませんでした。">
            <MonthlySummarySection
              isCurrentMonth={month === currentMonth}
              key={sectionRetryKey}
              month={month}
              onRetry={() => setSectionRetryKey((key) => key + 1)}
              weeklyStartDay={weeklyStartDay}
            />
          </SummarySectionErrorBoundary>
        </Stack>
      </Box>
    </QuietInteractionThemeProvider>
  );
}
