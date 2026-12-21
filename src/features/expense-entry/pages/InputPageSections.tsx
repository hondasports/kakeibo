import { useCallback, useMemo, useState } from "react";
import { Alert, Box, Button, Skeleton, Stack } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { ExpenseEntryForm } from "../components/ExpenseEntryForm";
import { RecurringDueSection } from "../components/RecurringDueSection";
import { ActiveGroupLink } from "../../group-admin";
import type { ExpenseEntryPrefill } from "../types/prefill";
import {
  buildWeekBandDays,
  useJapanToday,
  WEEK_SESSION_LOAD_ERROR_MESSAGE,
  WeekNavigator,
  WeekWeatherBand,
  type WeekBandExpense,
} from "../../week";
import { SuzumemoLoadingState } from "../../ui";
import type { Id } from "../../../../convex/_generated/dataModel";

type ActiveCategory = {
  _id: Id<"categories">;
  name: string;
  color: string;
  sortOrder?: number;
};

/** 週次セッションの読み込み失敗と再試行を表示する。 */
export function InputPageSessionError({
  sessionError,
  retrySession,
}: {
  sessionError: string;
  retrySession: () => void;
}) {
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

/** カテゴリ未登録の案内を表示する。 */
function InputPageEmptyCategoriesNotice() {
  return (
    <Alert
      action={
        <Button color="inherit" component={RouterLink} size="small" to="/settings">
          カテゴリ設定を開く
        </Button>
      }
      severity="info"
      variant="outlined"
    >
      カテゴリがまだ登録されていません。支出を記録するには、設定でカテゴリを追加してください。
    </Alert>
  );
}

/** 定期支出と支出入力フォームを表示する。 */
function InputPageEntrySection({
  categories,
  initialPrefill,
  prefillApplied,
  todayDate,
  weekEndDate,
  weekStartDate,
  onDateChange,
  onEditStart,
  onSaved,
  onUndoSuccess,
}: {
  categories: ActiveCategory[] | undefined;
  initialPrefill: ExpenseEntryPrefill | undefined;
  prefillApplied: boolean;
  todayDate: string;
  weekEndDate: string;
  weekStartDate: string;
  onDateChange: (date: string) => void;
  onEditStart: () => void;
  onSaved: (saved: { date: string }) => void;
  onUndoSuccess: () => void;
}) {
  if (categories === undefined) {
    return (
      <SuzumemoLoadingState
        label="カテゴリを読み込み中"
        message="カテゴリを読み込んでいます…"
        variant="page"
      />
    );
  }
  return (
    <>
      {categories.length === 0 && <InputPageEmptyCategoriesNotice />}
      <RecurringDueSection />
      <ExpenseEntryForm
        initialPrefill={prefillApplied ? undefined : initialPrefill}
        todayDate={todayDate}
        weekStartDate={weekStartDate}
        weekEndDate={weekEndDate}
        categories={categories}
        onDateChange={onDateChange}
        onEditStart={onEditStart}
        onSaved={onSaved}
        onUndoSuccess={onUndoSuccess}
      />
    </>
  );
}

/** 週ナビゲーション・週状態・支出入力領域を表示する。 */
export function InputPageContent({
  categories,
  initialPrefill,
  isCompact,
  isCurrentWeek,
  prefillApplied,
  weekEndDate,
  weekStartDate,
  weekSummary,
  goToNextWeek,
  goToPreviousWeek,
}: {
  categories: ActiveCategory[] | undefined;
  initialPrefill: ExpenseEntryPrefill | undefined;
  isCompact: boolean;
  isCurrentWeek: boolean;
  prefillApplied: boolean;
  weekEndDate: string;
  weekStartDate: string;
  weekSummary: { receipts: readonly WeekBandExpense[] } | undefined;
  goToNextWeek: () => void;
  goToPreviousWeek: () => void;
}) {
  const today = useJapanToday();
  const [inputDate, setInputDate] = useState<string | null>(null);
  const [markedDate, setMarkedDate] = useState<string | null>(null);
  const bandDays = useMemo(
    () =>
      weekSummary
        ? buildWeekBandDays({
            weekStartDate,
            weekEndDate,
            today,
            expenses: weekSummary.receipts,
          })
        : null,
    [today, weekEndDate, weekStartDate, weekSummary],
  );
  const handleDateChange = useCallback((date: string) => setInputDate(date), []);
  const handleEditStart = useCallback(() => setMarkedDate(null), []);
  const handleSaved = useCallback((saved: { date: string }) => setMarkedDate(saved.date), []);
  const handleUndoSuccess = useCallback(() => setMarkedDate(null), []);

  return (
    <Box className="app-main" sx={{ minWidth: 0, maxWidth: "100%" }}>
      <Stack spacing={3}>
        {isCompact ? <ActiveGroupLink /> : null}
        <WeekNavigator
          compactOnMobile={isCompact}
          weekStartDate={weekStartDate}
          weekEndDate={weekEndDate}
          isCurrentWeek={isCurrentWeek}
          onPreviousWeek={goToPreviousWeek}
          onNextWeek={goToNextWeek}
        />

        {bandDays ? (
          <WeekWeatherBand
            days={bandDays}
            inputDate={inputDate}
            markedDate={markedDate}
            showTotals={!isCompact}
          />
        ) : (
          <Skeleton
            aria-label="今週の記録を読み込み中"
            height={isCompact ? 88 : 120}
            sx={{ borderRadius: 1 }}
            variant="rectangular"
          />
        )}

        <InputPageEntrySection
          categories={categories}
          initialPrefill={initialPrefill}
          prefillApplied={prefillApplied}
          todayDate={today}
          weekEndDate={weekEndDate}
          weekStartDate={weekStartDate}
          onDateChange={handleDateChange}
          onEditStart={handleEditStart}
          onSaved={handleSaved}
          onUndoSuccess={handleUndoSuccess}
        />
      </Stack>
    </Box>
  );
}
