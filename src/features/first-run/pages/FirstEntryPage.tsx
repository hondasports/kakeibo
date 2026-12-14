import { api } from "../../../../convex/_generated/api";
import { useEffect, useRef, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { useQuery } from "convex/react";
import {
  Alert,
  Box,
  Button,
  Link,
  Skeleton,
  Stack,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { getTodayDateStringInJapan } from "../../../../lib/domain/common/date";
import { formatYen } from "../../../../lib/domain/common/currency";
import { useWeekSession, type WeekSession } from "../../dashboard";
import {
  buildWeekBandDays,
  WEEK_SESSION_LOAD_ERROR_MESSAGE,
  WeekWeatherBand,
  type WeekBandDay,
} from "../../week";
import { SuzumemoLoadingState } from "../../ui";
import { FirstEntryForm, type FirstEntryDateOption } from "../components/FirstEntryForm";
import { FirstRunSteps } from "../components/FirstRunSteps";
import { useJapanToday } from "../hooks/useJapanToday";

/** 今週の開始日〜今日を、日付の選択肢にする。未来の日は選べない。 */
function buildDateOptions(weekSession: WeekSession, today: string): FirstEntryDateOption[] {
  return buildWeekBandDays({
    weekStartDate: weekSession.weekStartDate,
    weekEndDate: weekSession.weekEndDate,
    today,
    expenses: [],
  })
    .filter((day) => !day.isFuture)
    .map((day) => ({
      isoDate: day.isoDate,
      label: `${day.dateLabel}（${day.weekdayLabel}）${day.isToday ? "今日" : ""}`,
    }));
}

function isTodayOutsideWeek(today: string, weekSession: WeekSession): boolean {
  return today < weekSession.weekStartDate || today > weekSession.weekEndDate;
}

/** 帯の下の1行。スマホではマスに合計を出さないため、今日の合計はここで示す。 */
function BandCaption({ days }: { days: readonly WeekBandDay[] }) {
  const weekCount = days.reduce((sum, day) => sum + day.expenseCount, 0);
  if (weekCount === 0) {
    return <>今週はまだ記録がありません。今日から始めましょう。</>;
  }
  const weekTotal = days.reduce((sum, day) => sum + day.expenseTotalYen, 0);
  const today = days.find((day) => day.isToday);
  const todayText =
    today && today.expenseCount > 0
      ? `今日 ${today.expenseCount}件 ${formatYen(today.expenseTotalYen)}`
      : "今日はまだ記録がありません";
  return (
    <>
      {todayText}
      <Box component="span" sx={{ mx: 1 }}>
        ／
      </Box>
      今週 {weekCount}件 {formatYen(weekTotal)}
    </>
  );
}

function FirstEntryContent({
  onDateSyncNeeded,
  today,
  weekSession,
}: {
  onDateSyncNeeded: () => void;
  today: string;
  weekSession: WeekSession;
}) {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"));
  const categories = useQuery(api.categories.queries.listActive);
  const summary = useQuery(api.receipts.summaries.getWeekSummaryWithCategories, {
    weekStartDate: weekSession.weekStartDate,
  });
  const [markedDate, setMarkedDate] = useState<string | null>(null);
  const isWeekUpdating = isTodayOutsideWeek(today, weekSession);
  const days = summary
    ? buildWeekBandDays({
        weekStartDate: weekSession.weekStartDate,
        weekEndDate: weekSession.weekEndDate,
        today,
        expenses: summary.receipts,
      })
    : null;

  return (
    <Stack spacing={{ xs: 2, md: 3 }}>
      <FirstRunSteps current={3} />

      <Box component="section" aria-label="今週の帯">
        {days ? (
          <>
            <WeekWeatherBand days={days} markedDate={markedDate} showTotals={isDesktop} />
            <Typography color="text.secondary" sx={{ mt: 1 }} variant="caption" component="p">
              <BandCaption days={days} />
            </Typography>
          </>
        ) : (
          <Skeleton
            aria-label="今週の記録を読み込み中"
            height={isDesktop ? 120 : 88}
            sx={{ borderRadius: 1 }}
            variant="rectangular"
          />
        )}
      </Box>

      <Box
        className="paper-panel"
        component="section"
        aria-labelledby="first-entry-heading"
        sx={{ boxSizing: "border-box", maxWidth: { md: 640 }, p: { xs: 2, md: 3 }, width: "100%" }}
      >
        <Typography component="h1" id="first-entry-heading" sx={{ fontWeight: 700 }} variant="h5">
          今日の1件
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 2.5 }} variant="body2">
          金額と種類だけで保存できます。
        </Typography>
        {categories === undefined ? (
          <Skeleton height={240} variant="rectangular" />
        ) : (
          <FirstEntryForm
            categories={categories}
            dateOptions={buildDateOptions(weekSession, today)}
            defaultDate={today}
            isWeekUpdating={isWeekUpdating}
            resolveDefaultDate={getTodayDateStringInJapan}
            onDateSyncNeeded={onDateSyncNeeded}
            onEditStart={() => setMarkedDate(null)}
            onSaved={(saved) => setMarkedDate(saved.date)}
          />
        )}
      </Box>

      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={{ xs: 1.5, sm: 3 }}
        sx={{ alignItems: { xs: "center", sm: "flex-start" }, pb: 2 }}
      >
        <Link component={RouterLink} to="/weeks/current/input">
          レシートを撮ってAIに下書きしてもらう
        </Link>
        <Link component={RouterLink} to="/">
          ダッシュボードへ
        </Link>
      </Stack>
    </Stack>
  );
}

/**
 * 初回体験の最後の画面。今週の帯と今日の1件の入力を1画面に置く。
 * グループ作成の直後に開く。
 */
export function FirstEntryPage() {
  const { weekSession, sessionError, retrySession } = useWeekSession();
  const myGroup = useQuery(api.groups.queries.getMyGroup);
  const [todaySyncKey, setTodaySyncKey] = useState(0);
  const today = useJapanToday(todaySyncKey);
  const lastRefreshedTodayRef = useRef<string | null>(null);
  const previousGroupIdRef = useRef<string | null | undefined>(undefined);
  const activeGroupId = myGroup?._id ?? null;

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

  useEffect(() => {
    if (myGroup === undefined) return;
    if (previousGroupIdRef.current !== undefined && previousGroupIdRef.current !== activeGroupId) {
      retrySession();
    }
    previousGroupIdRef.current = activeGroupId;
  }, [myGroup, activeGroupId, retrySession]);

  if ((!weekSession || myGroup === undefined) && !sessionError) {
    return (
      <SuzumemoLoadingState
        label="データを読み込み中"
        message="今週の記録を準備しています…"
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

  return (
    <Box className="app-main">
      <FirstEntryContent
        key={activeGroupId ?? "no-group"}
        onDateSyncNeeded={() => setTodaySyncKey((key) => key + 1)}
        today={today}
        weekSession={weekSession}
      />
    </Box>
  );
}
