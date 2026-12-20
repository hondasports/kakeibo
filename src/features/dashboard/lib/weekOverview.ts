import { formatYen } from "../../../../lib/domain/common/currency";
import { calcPrevWeekDiff } from "../../../../lib/domain/week/comparison";

const SAME_RANGE_YEN = 500;

export type DashboardWeekOverviewInput = {
  count: number;
  currentTotalAmountYen: number;
  prevWeekTotalAmountYen: number | null;
};

/** 今週の支出と前週の支出を比べ、責めない穏やかな1行の概況文を返す。 */
export function buildDashboardWeekOverview({
  count,
  currentTotalAmountYen,
  prevWeekTotalAmountYen,
}: DashboardWeekOverviewInput): string {
  if (prevWeekTotalAmountYen === null) {
    return count === 0
      ? "今週はまだ支出の記録がありません"
      : "先週の記録がないため、比較データはまだありません";
  }

  if (prevWeekTotalAmountYen === 0 && count === 0 && currentTotalAmountYen === 0) {
    return "今週・先週とも支出はまだありません";
  }

  const diff = calcPrevWeekDiff(currentTotalAmountYen, prevWeekTotalAmountYen) ?? 0;
  const absDiff = Math.abs(diff);

  // 浮動小数点誤差を避けるため、10%以内かは整数乗算で判定する。
  if (
    absDiff <= SAME_RANGE_YEN ||
    (prevWeekTotalAmountYen > 0 && absDiff * 10 <= prevWeekTotalAmountYen)
  ) {
    return "先週と同じくらい";
  }

  return `先週より ${formatYen(absDiff)} ${diff > 0 ? "多め" : "少なめ"}`;
}
