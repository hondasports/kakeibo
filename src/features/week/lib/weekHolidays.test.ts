import { describe, expect, it } from "vitest";
import { loadWeekHolidayNames } from "./weekHolidays";

describe("loadWeekHolidayNames", () => {
  it("JSTのISO日付をキーに、週内の祝日名を返す", async () => {
    await expect(loadWeekHolidayNames("2025-12-29", "2026-01-04")).resolves.toEqual({
      "2026-01-01": "元日",
    });
  });

  it("週の範囲内だけを返し、データにない年は空にする", async () => {
    await expect(loadWeekHolidayNames("2026-01-12", "2026-01-18")).resolves.toEqual({
      "2026-01-12": "成人の日",
    });
    await expect(loadWeekHolidayNames("1800-01-01", "1800-01-07")).resolves.toEqual({});
  });
});
