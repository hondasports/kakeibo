import { useEffect, useState } from "react";
import type { WeekBandDay } from "../lib/weekBand";
import { loadWeekHolidayNames, type WeekHolidayNames } from "../lib/weekHolidays";

const emptyWeekHolidayNames: WeekHolidayNames = {};

export function useWeekHolidayNames(days: readonly WeekBandDay[]): WeekHolidayNames {
  const weekStartDate = days[0]?.isoDate ?? null;
  const weekEndDate = days.at(-1)?.isoDate ?? null;
  const rangeKey = weekStartDate && weekEndDate ? `${weekStartDate}/${weekEndDate}` : "";
  const [loaded, setLoaded] = useState<{ rangeKey: string; names: WeekHolidayNames } | null>(null);

  useEffect(() => {
    if (!weekStartDate || !weekEndDate) return;
    let active = true;
    void loadWeekHolidayNames(weekStartDate, weekEndDate).then(
      (names) => {
        if (active) {
          setLoaded({ rangeKey, names });
        }
      },
      () => {
        if (active) {
          setLoaded({ rangeKey, names: emptyWeekHolidayNames });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [rangeKey, weekEndDate, weekStartDate]);

  return loaded?.rangeKey === rangeKey ? loaded.names : emptyWeekHolidayNames;
}
