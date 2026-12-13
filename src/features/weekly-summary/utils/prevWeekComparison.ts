import { calcPrevWeekDiff } from "../../../../lib/domain/week/comparison";

export function calcWeeklySummaryPrevWeekDiff(
  currentTotalAmountYen: number,
  prevWeekTotalAmountYen: number | null,
): number | null {
  if (prevWeekTotalAmountYen === 0) {
    return null;
  }
  return calcPrevWeekDiff(currentTotalAmountYen, prevWeekTotalAmountYen);
}
