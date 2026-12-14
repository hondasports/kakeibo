import { useEffect, useState } from "react";
import { addDays, getTodayDateStringInJapan } from "../../../../lib/domain/common/date";

function msUntilNextJapanMidnight(nowMs: number): number {
  const today = getTodayDateStringInJapan(nowMs);
  const nextMidnightMs = Date.parse(`${addDays(today, 1)}T00:00:00+09:00`);
  return Math.max(nextMidnightMs - nowMs, 1);
}

export function useJapanToday(): string {
  const [today, setToday] = useState(() => getTodayDateStringInJapan());

  useEffect(() => {
    let timerId: number | undefined;
    let disposed = false;

    const syncToday = () => {
      const nextToday = getTodayDateStringInJapan();
      setToday((current) => (current === nextToday ? current : nextToday));
    };

    const scheduleNext = () => {
      if (disposed) return;
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
      const delay = msUntilNextJapanMidnight(Date.now());
      timerId = window.setTimeout(() => {
        timerId = undefined;
        syncToday();
        scheduleNext();
      }, delay);
    };

    const syncAndReschedule = () => {
      syncToday();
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
  }, []);

  return today;
}
