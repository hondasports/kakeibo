import { useEffect, useRef, useState } from "react";
import { isTodayOutsideWeek } from "../lib/weekSession";

type WeekSessionRange = {
  weekStartDate: string;
  weekEndDate: string;
} | null;

type RefreshStatus = "idle" | "retrying" | "waitingForOpportunity";

/**
 * JSTの今日が週セッションの外へ進んだら、週セッションを取り直す。
 * 取り直し中は重ねて呼ばず、古い週が返ったときは次の描画・フォーカス・タブ復帰で再度試せるようにする。
 */
export function useRefreshWeekSessionOnDayChange(
  today: string,
  weekSession: WeekSessionRange,
  retrySession: () => void,
  isWeekSessionLoading: boolean,
) {
  const retrySessionRef = useRef(retrySession);
  const refreshStatusRef = useRef<RefreshStatus>("idle");
  const wasWeekSessionLoadingRef = useRef(isWeekSessionLoading);
  const [, setRetryOpportunityKey] = useState(0);

  useEffect(() => {
    const markRetryOpportunity = () => {
      if (refreshStatusRef.current === "waitingForOpportunity") {
        setRetryOpportunityKey((key) => key + 1);
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        markRetryOpportunity();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", markRetryOpportunity);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", markRetryOpportunity);
    };
  }, []);

  useEffect(() => {
    retrySessionRef.current = retrySession;
    const finishedWeekSessionLoading = wasWeekSessionLoadingRef.current && !isWeekSessionLoading;
    wasWeekSessionLoadingRef.current = isWeekSessionLoading;

    if (!weekSession || !isTodayOutsideWeek(today, weekSession)) {
      refreshStatusRef.current = "idle";
      return;
    }
    if (isWeekSessionLoading) return;

    if (refreshStatusRef.current === "retrying") {
      if (finishedWeekSessionLoading) {
        refreshStatusRef.current = "waitingForOpportunity";
      }
      return;
    }
    if (refreshStatusRef.current === "waitingForOpportunity" && finishedWeekSessionLoading) {
      return;
    }

    refreshStatusRef.current = "retrying";
    retrySessionRef.current();
  });
}
