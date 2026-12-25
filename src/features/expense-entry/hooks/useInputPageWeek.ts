import { api } from "../../../../convex/_generated/api";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  addWeeks,
  getCurrentWeekStartDate,
  getWeekEndDate,
  isFutureWeek,
  normalizeWeekStartDate,
  WEEK_SESSION_LOAD_ERROR_MESSAGE,
} from "../../week";
import type { WeekSessionStatus } from "../../../../lib/domain/weekSessions/store";

export type InputPageWeekSession = {
  weekStartDate: string;
  weekEndDate: string;
  status: WeekSessionStatus;
  reviewMemo?: string;
};

type UserProfile = ReturnType<typeof useUserProfile>;

/** ユーザープロフィールを読む。 */
function useUserProfile() {
  return useQuery(api.users.queries.getUserProfile);
}

/** 週開始曜日の設定反映と選択中週を管理する。 */
function useInputPageWeekStart(userProfile: UserProfile, initialEntryDate?: string) {
  const weeklyStartDay = userProfile?.weeklyStartDay ?? 1;
  const currentWeekStartDate = useMemo(
    () => getCurrentWeekStartDate(weeklyStartDay),
    [weeklyStartDay],
  );
  const [weekStartDate, setWeekStartDate] = useState(() => getCurrentWeekStartDate());
  const [settingsApplied, setSettingsApplied] = useState(false);

  if (userProfile !== undefined && !settingsApplied) {
    setSettingsApplied(true);
    const initialWeekStartDate = initialEntryDate
      ? normalizeWeekStartDate(initialEntryDate, weeklyStartDay)
      : null;
    const initialWeekIsOpen =
      initialWeekStartDate !== null && !isFutureWeek(initialWeekStartDate, currentWeekStartDate);
    setWeekStartDate(initialWeekIsOpen ? initialWeekStartDate : currentWeekStartDate);
  }

  return {
    currentWeekStartDate,
    setWeekStartDate,
    settingsApplied,
    weekStartDate,
  };
}

/** 週次セッションの取得結果・エラー・retry回数を保持する。 */
function useInputPageSessionState() {
  const [weekSession, setWeekSession] = useState<InputPageWeekSession | null>(null);
  const [sessionError, setSessionError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [sessionRetryCount, setSessionRetryCount] = useState(0);
  return {
    isLoading,
    sessionError,
    sessionRetryCount,
    setIsLoading,
    setSessionError,
    setSessionRetryCount,
    setWeekSession,
    weekSession,
  };
}

/** 週が変わったときに古いセッション状態を初期化する。 */
function useResetSessionOnWeekChange({
  setIsLoading,
  setSessionError,
  setWeekSession,
  settingsApplied,
  weekStartDate,
}: {
  setIsLoading: (loading: boolean) => void;
  setSessionError: (error: string) => void;
  setWeekSession: (session: InputPageWeekSession | null) => void;
  settingsApplied: boolean;
  weekStartDate: string;
}) {
  const [requestedWeekStartDate, setRequestedWeekStartDate] = useState<string | null>(null);
  if (settingsApplied && requestedWeekStartDate !== weekStartDate) {
    setRequestedWeekStartDate(weekStartDate);
    setIsLoading(true);
    setWeekSession(null);
    setSessionError("");
  }
}

/** 対象週のセッションを取得または作成する。 */
function useInputPageSessionLoader({
  settingsApplied,
  sessionRetryCount,
  setIsLoading,
  setSessionError,
  setWeekSession,
  userProfile,
  weekStartDate,
}: {
  settingsApplied: boolean;
  sessionRetryCount: number;
  setIsLoading: (loading: boolean) => void;
  setSessionError: (error: string) => void;
  setWeekSession: (session: InputPageWeekSession | null) => void;
  userProfile: UserProfile;
  weekStartDate: string;
}) {
  const getOrCreateSession = useMutation(api.weekSessions.mutations.getOrCreateWeekSession);
  useEffect(() => {
    if (userProfile === undefined || !settingsApplied) {
      return;
    }
    let cancelled = false;
    getOrCreateSession({ weekStartDate })
      .then((session) => {
        if (cancelled) return;
        setWeekSession(session);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error("週次セッション初期化失敗:", err);
        setSessionError(WEEK_SESSION_LOAD_ERROR_MESSAGE);
        setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    getOrCreateSession,
    settingsApplied,
    userProfile,
    weekStartDate,
    sessionRetryCount,
    setIsLoading,
    setSessionError,
    setWeekSession,
  ]);
}

/** 前週・次週への移動操作を組み立てる。 */
function useInputPageWeekNavigation({
  currentWeekStartDate,
  setWeekStartDate,
  weekStartDate,
}: {
  currentWeekStartDate: string;
  setWeekStartDate: React.Dispatch<React.SetStateAction<string>>;
  weekStartDate: string;
}) {
  const goToPreviousWeek = () => {
    setWeekStartDate((prev) => addWeeks(prev, -1));
  };

  const goToNextWeek = () => {
    const next = addWeeks(weekStartDate, 1);
    if (!isFutureWeek(next, currentWeekStartDate)) {
      setWeekStartDate(next);
    }
  };

  return { goToNextWeek, goToPreviousWeek };
}

/** セッション取得を初期化してretry回数を進める。 */
function createSessionRetry({
  isLoading,
  setIsLoading,
  setSessionError,
  setSessionRetryCount,
  setWeekSession,
}: {
  isLoading: boolean;
  setIsLoading: (loading: boolean) => void;
  setSessionError: (error: string) => void;
  setSessionRetryCount: React.Dispatch<React.SetStateAction<number>>;
  setWeekSession: (session: InputPageWeekSession | null) => void;
}) {
  return () => {
    if (isLoading) return;
    setWeekSession(null);
    setSessionError("");
    setIsLoading(true);
    setSessionRetryCount((count) => count + 1);
  };
}

/**
 * 入力ページで任意週のセッションを取得または作成するカスタムフック。
 * 前週・次週ナビゲーションもサポートする。
 */
export function useInputPageWeek({ initialEntryDate }: { initialEntryDate?: string } = {}) {
  const userProfile = useUserProfile();
  const [initialEntryDateAtMount] = useState(initialEntryDate);
  const { currentWeekStartDate, setWeekStartDate, settingsApplied, weekStartDate } =
    useInputPageWeekStart(userProfile, initialEntryDateAtMount);
  const weekEndDate = getWeekEndDate(weekStartDate);
  const sessionState = useInputPageSessionState();
  useResetSessionOnWeekChange({
    setIsLoading: sessionState.setIsLoading,
    setSessionError: sessionState.setSessionError,
    setWeekSession: sessionState.setWeekSession,
    settingsApplied,
    weekStartDate,
  });
  useInputPageSessionLoader({
    settingsApplied,
    sessionRetryCount: sessionState.sessionRetryCount,
    setIsLoading: sessionState.setIsLoading,
    setSessionError: sessionState.setSessionError,
    setWeekSession: sessionState.setWeekSession,
    userProfile,
    weekStartDate,
  });
  const { goToNextWeek, goToPreviousWeek } = useInputPageWeekNavigation({
    currentWeekStartDate,
    setWeekStartDate,
    weekStartDate,
  });
  const retrySession = createSessionRetry(sessionState);

  return {
    weekStartDate,
    weekEndDate,
    weekSession: sessionState.weekSession,
    setWeekSession: sessionState.setWeekSession,
    sessionError: sessionState.sessionError,
    isLoading: sessionState.isLoading || userProfile === undefined,
    isCurrentWeek: weekStartDate === currentWeekStartDate,
    goToPreviousWeek,
    goToNextWeek,
    retrySession,
  };
}
