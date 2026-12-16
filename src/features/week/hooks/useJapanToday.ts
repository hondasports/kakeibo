import { useCallback, useEffect, useState } from "react";
import { addDays, getTodayDateStringInJapan } from "../../../../lib/domain/common/date";

/** 次の JST 00:00:00 までのミリ秒数を返す。 */
function msUntilNextJapanMidnight(nowMs: number): number {
  const today = getTodayDateStringInJapan(nowMs);
  const nextMidnightMs = Date.parse(`${addDays(today, 1)}T00:00:00+09:00`);
  return Math.max(nextMidnightMs - nowMs, 1);
}

function useJapanTodayState() {
  const [today, setToday] = useState(() => getTodayDateStringInJapan());
  const refreshToday = useCallback(() => {
    const nextToday = getTodayDateStringInJapan();
    setToday((current) => (current === nextToday ? current : nextToday));
  }, []);

  useEffect(() => {
    refreshToday();
  }, [refreshToday]);

  useEffect(() => {
    let timerId: number | undefined;
    let disposed = false;

    const scheduleNext = () => {
      if (disposed) return;
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
      const delay = msUntilNextJapanMidnight(Date.now());
      timerId = window.setTimeout(() => {
        timerId = undefined;
        refreshToday();
        scheduleNext();
      }, delay);
    };

    const syncAndReschedule = () => {
      refreshToday();
      scheduleNext();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncAndReschedule();
      }
    };

    scheduleNext();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", syncAndReschedule);

    return () => {
      disposed = true;
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", syncAndReschedule);
    };
  }, [refreshToday]);

  return { refreshToday, today };
}

/**
 * JST の今日（YYYY-MM-DD）を返し、日付が変わったら自動で更新する。
 * 午前0時のタイマーに加え、タブ復帰・フォーカス復帰時にも再評価する。
 */
export function useJapanToday(): string {
  return useJapanTodayState().today;
}

/**
 * 自動更新に加えて、呼び出し元が保存直前のずれを検出したときに手動で再同期できる今日を返す。
 */
export function useJapanTodayWithRefresh() {
  return useJapanTodayState();
}
