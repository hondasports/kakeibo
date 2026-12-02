import { api } from "../../../../convex/_generated/api";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery_experimental } from "convex/react";
import { Alert, Box, Button, Snackbar, Stack, Typography } from "@mui/material";
import { ExpenseEntryDeleteDialog } from "../../summary-shared/components/ExpenseEntryDeleteDialog";
import { ExpenseEntryEditDialog } from "../../summary-shared/components/ExpenseEntryEditDialog";
import { CategoryBreakdownCard } from "../../summary-shared/components/CategoryBreakdownCard";
import { IncomeListCard } from "../../summary-shared/components/IncomeListCard";
import { ReceiptListCard } from "../../summary-shared/components/ReceiptListCard";
import { incomeItemToReceiptItem } from "../../summary-shared/types/types";
import { receiptItemToEntryPrefill } from "../../summary-shared/lib/receiptToEntryPrefill";
import { HistoryNavigation } from "../../app-shell";
import { SummarySectionErrorBoundary } from "../../summary-shared/components/SummarySectionErrorBoundary";
import { getCurrentWeekStartDate } from "../../week";
import { MonthlySpendingCalendar } from "../components/MonthlySpendingCalendar";
import { MonthNavigator } from "../components/MonthNavigator";
import { MonthlyMetricsPanel } from "../../summary-shared/components/MonthlyMetricsPanel";
import { formatYearLabel } from "../../../../lib/domain/common/year";
import { addMonths, getCurrentMonth, isFutureMonth, normalizeMonth } from "../lib/monthNavigation";
import { isDateInMonth } from "../utils/monthlySpendingCalendar";
import { useMonthlyDateSelection } from "../hooks/useMonthlyDateSelection";
import { useMonthlyRecordActions } from "../hooks/useMonthlyRecordActions";
import { useMonthlySummaryData } from "../hooks/useMonthlySummaryData";

function MonthlySummarySection({
  isCurrentMonth,
  month,
  onRetry,
}: {
  isCurrentMonth: boolean;
  month: string;
  onRetry: () => void;
}) {
  const navigate = useNavigate();
  const { myGroup, categoriesResult, categories, isSummaryLoading, summary } =
    useMonthlySummaryData(month);
  const {
    selectedDate,
    visibleReceipts,
    visibleIncomes,
    dateLabel,
    detailHeadingRef,
    handleDateSelect,
  } = useMonthlyDateSelection({
    month,
    receipts: summary.receipts,
    incomes: summary.incomes,
  });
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
    handleConfirmDelete,
  } = useMonthlyRecordActions();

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
      <MonthlySpendingCalendar
        expenses={summary.receipts}
        incomes={summary.incomes}
        isLoading={isSummaryLoading}
        month={month}
        onDateSelect={handleDateSelect}
        selectedDate={selectedDate}
      />

      {deleteError && (
        <Alert severity="error" variant="outlined" onClose={() => setDeleteError("")}>
          {deleteError}
        </Alert>
      )}

      <MonthlyMetricsPanel
        isLoading={isSummaryLoading}
        monthlyBudgetYen={myGroup?.monthlyBudgetYen ?? undefined}
        netAmountYen={summary.netAmountYen}
        scopeLabel={selectedDate ? "集計範囲：月全体" : undefined}
        showBudget={isCurrentMonth}
        totalAmountYen={summary.totalAmountYen}
        totalIncomeYen={summary.totalIncomeYen}
      />

      <CategoryBreakdownCard
        byCategory={summary.byCategory}
        count={summary.count}
        emptyMessage="この月の支出はまだありません"
        isLoading={isSummaryLoading}
        scopeLabel={selectedDate ? "集計範囲：月全体" : undefined}
        showPercentage
        title="支出カテゴリ"
        totalAmountYen={summary.totalAmountYen}
      />

      {selectedDate && dateLabel && (
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1}
          sx={{ alignItems: { xs: "stretch", sm: "center" }, justifyContent: "space-between" }}
        >
          <Typography component="h2" ref={detailHeadingRef} tabIndex={-1} variant="h6">
            {dateLabel}の明細
          </Typography>
          <Button
            onClick={() => navigate(`/months/${month}`)}
            sx={{ alignSelf: { xs: "flex-start", sm: "auto" }, minHeight: 44 }}
            variant="outlined"
          >
            月全体を見る
          </Button>
        </Stack>
      )}

      <ReceiptListCard
        count={visibleReceipts.length}
        emptyMessage={
          selectedDate ? "この日の支出はまだありません" : "この月の支出はまだありません"
        }
        isLoading={isSummaryLoading}
        listAriaLabel={dateLabel ? `${dateLabel}の支出一覧` : "月次サマリーの支出一覧"}
        onCopyReceipt={(receipt) =>
          navigate("/weeks/current/input", {
            state: { prefill: receiptItemToEntryPrefill(receipt) },
          })
        }
        onDeleteReceipt={setDeletingReceipt}
        onEditReceipt={setEditingReceipt}
        receipts={visibleReceipts}
      />

      <IncomeListCard
        count={visibleIncomes.length}
        emptyMessage={
          selectedDate ? "この日の収入はまだありません" : "この月の収入はまだありません"
        }
        incomes={visibleIncomes}
        isLoading={isSummaryLoading}
        listAriaLabel={dateLabel ? `${dateLabel}の収入一覧` : "月次サマリーの収入一覧"}
        onDeleteIncome={(income) => setDeletingReceipt(incomeItemToReceiptItem(income))}
        onEditIncome={(income) => setEditingReceipt(incomeItemToReceiptItem(income))}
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

      <Snackbar
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        autoHideDuration={3000}
        onClose={() => setSaveMessage("")}
        open={saveMessage.length > 0}
      >
        <Alert
          aria-live="polite"
          onClose={() => setSaveMessage("")}
          role="status"
          severity="success"
        >
          {saveMessage}
        </Alert>
      </Snackbar>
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
          sx={{ alignSelf: { xs: "stretch", sm: "flex-start" }, minHeight: 44 }}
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
          />
        </SummarySectionErrorBoundary>
      </Stack>
    </Box>
  );
}
