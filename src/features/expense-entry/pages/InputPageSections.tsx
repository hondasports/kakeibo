import { Alert, Box, Button, Stack } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { ExpenseEntryForm } from "../components/ExpenseEntryForm";
import { RecurringDueSection } from "../components/RecurringDueSection";
import type { ExpenseEntryPrefill } from "../types/prefill";
import { WEEK_SESSION_LOAD_ERROR_MESSAGE, WeekNavigator, WeekStatusPanel } from "../../week";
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
  weekEndDate,
  weekStartDate,
}: {
  categories: ActiveCategory[] | undefined;
  initialPrefill: ExpenseEntryPrefill | undefined;
  prefillApplied: boolean;
  weekEndDate: string;
  weekStartDate: string;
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
        weekStartDate={weekStartDate}
        weekEndDate={weekEndDate}
        categories={categories}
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
  weekSummary: { count: number; totalAmountYen: number } | undefined;
  goToNextWeek: () => void;
  goToPreviousWeek: () => void;
}) {
  return (
    <Box className="app-main" sx={{ minWidth: 0, maxWidth: "100%" }}>
      <Stack spacing={3}>
        <WeekNavigator
          compactOnMobile={isCompact}
          weekStartDate={weekStartDate}
          weekEndDate={weekEndDate}
          isCurrentWeek={isCurrentWeek}
          onPreviousWeek={goToPreviousWeek}
          onNextWeek={goToNextWeek}
        />

        {weekSummary !== undefined && (
          <WeekStatusPanel
            count={weekSummary.count}
            isCurrentWeek={isCurrentWeek}
            totalAmountYen={weekSummary.totalAmountYen}
            weekStartDate={weekStartDate}
          />
        )}

        <InputPageEntrySection
          categories={categories}
          initialPrefill={initialPrefill}
          prefillApplied={prefillApplied}
          weekEndDate={weekEndDate}
          weekStartDate={weekStartDate}
        />
      </Stack>
    </Box>
  );
}
