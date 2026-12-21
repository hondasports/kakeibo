import { generateWeekDays } from "./weekNavigation";

export type WeekHolidayNames = Readonly<Record<string, string>>;

type HolidayJp = {
  holidays: Record<string, { name: string }>;
};

type HolidayJpModule = HolidayJp | { default: HolidayJp };

const weekHolidayNamesCache = new Map<string, Promise<WeekHolidayNames>>();

function readHolidayJpModule(moduleNamespace: unknown): HolidayJp {
  const holidayJpModule = moduleNamespace as HolidayJpModule;
  return "default" in holidayJpModule ? holidayJpModule.default : holidayJpModule;
}

export function loadWeekHolidayNames(
  weekStartDate: string,
  weekEndDate: string,
): Promise<WeekHolidayNames> {
  const cacheKey = `${weekStartDate}/${weekEndDate}`;
  const cached = weekHolidayNamesCache.get(cacheKey);
  if (cached) return cached;

  const promise = import("@holiday-jp/holiday_jp")
    .then((moduleNamespace) => {
      const holidayJp = readHolidayJpModule(moduleNamespace);
      const holidayNames: Record<string, string> = {};
      for (const day of generateWeekDays(weekStartDate, weekEndDate)) {
        const holiday = holidayJp.holidays[day.isoDate];
        if (holiday) {
          holidayNames[day.isoDate] = holiday.name;
        }
      }
      return holidayNames;
    })
    .catch((error: unknown) => {
      weekHolidayNamesCache.delete(cacheKey);
      throw error;
    });
  weekHolidayNamesCache.set(cacheKey, promise);
  return promise;
}
