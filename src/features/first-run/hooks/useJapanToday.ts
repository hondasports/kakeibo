import { useEffect, useState } from "react";
import { addDays, getTodayDateStringInJapan } from "../../../../lib/domain/common/date";

/** 次の JST 00:00:00 までのミリ秒数を返す。 */
function msUntilNextJapanMidnight(nowMs: number): number {
  const today = getTodayDateStringInJapan(nowMs);
  const nextMidnightMs = Date.parse(`${addDays(today, 1)}T00:00:00+09:00`);
  return Math.max(nextMidnightMs - nowMs, 0);
}

/**
 * JST の今日（YYYY-MM-DD）を返し、日付が変わったら自動で更新する。
 * 午前0時のタイマーに加え、タブ復帰・フォーカス復帰時にも再評価する。
 */
export function useJapanToday(): string {
  const [today, setToday] = useState(() => getTodayDateStringInJapan());

  useEffect(() => {
    let timerId: number | undefined;

    const scheduleNext = () => {
      const delay = msUntilNextJapanMidnight(Date.now());
      timerId = window.setTimeout(() => {
        const nextToday = getTodayDateStringInJapan();
        if (nextToday !== today) {
          setToday(nextToday);
          return;
        }
        // タイマーがわずかに早く発火した場合は1秒後に再確認する
        timerId = window.setTimeout(() => {
          setToday(getTodayDateStringInJapan());
        }, 1000);
      }, delay);
    };

    const syncToday = () => {
      const nextToday = getTodayDateStringInJapan();
      setToday((current) => (current === nextToday ? current : nextToday));
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncToday();
      }
    };

    scheduleNext();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", syncToday);

    return () => {
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", syncToday);
    };
  }, [today]);

  return today;
}
