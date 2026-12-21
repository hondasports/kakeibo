import { api } from "../../../../convex/_generated/api";
import { useQuery } from "convex/react";
import { useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useLocation } from "react-router-dom";
import { useInputPageWeek } from "../hooks/useInputPageWeek";
import { readInitialEntryDate, useInputPagePrefill } from "../hooks/useInputPagePrefill";
import { SuzumemoLoadingState } from "../../ui";
import { InputPageContent, InputPageSessionError } from "./InputPageSections";

/** 週次コンテキスト付きの支出入力ページを表示する。 */
export function InputPage() {
  const theme = useTheme();
  const isCompact = !useMediaQuery(theme.breakpoints.up("md"));
  const location = useLocation();
  const initialEntryDateForWeek = readInitialEntryDate(location.state);
  const {
    weekStartDate,
    weekEndDate,
    weekSession,
    sessionError,
    isLoading,
    isCurrentWeek,
    goToPreviousWeek,
    goToNextWeek,
    retrySession,
  } = useInputPageWeek({ initialEntryDate: initialEntryDateForWeek });

  const categories = useQuery(api.categories.queries.listActive);
  const weekSummary = useQuery(api.receipts.summaries.getWeekSummaryWithCategories, {
    weekStartDate,
  });
  const { initialEntryDate, initialPrefill, initialValuesApplied } = useInputPagePrefill({
    categoriesLoaded: categories !== undefined,
    weekSessionReady: weekSession !== null,
  });

  if (isLoading && !weekSession) {
    return (
      <SuzumemoLoadingState
        label="データを読み込み中"
        message="週次セッションを準備しています…"
        variant="page"
      />
    );
  }

  if (sessionError || (!isLoading && !weekSession)) {
    return <InputPageSessionError retrySession={retrySession} sessionError={sessionError} />;
  }

  return (
    <InputPageContent
      categories={categories}
      goToNextWeek={goToNextWeek}
      goToPreviousWeek={goToPreviousWeek}
      initialEntryDate={initialEntryDate}
      initialPrefill={initialPrefill}
      isCompact={isCompact}
      isCurrentWeek={isCurrentWeek}
      initialValuesApplied={initialValuesApplied}
      weekEndDate={weekEndDate}
      weekStartDate={weekStartDate}
      weekSummary={weekSummary}
    />
  );
}
