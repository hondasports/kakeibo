import { formatYen } from "../../../../lib/domain/common/currency";
import { addDays } from "../../../../lib/domain/common/date";
import { calcPrevWeekDiff } from "../../../../lib/domain/week/comparison";

const SAME_RANGE_YEN = 500;
const EMPTY_WEEK_OVERVIEW = "今週はまだ記録がありません。1件から書けます";
const BATCH_RECEIPT_HINT_DAYS = 14;

export type DashboardWeekOverviewInput = {
  count: number;
  currentTotalAmountYen: number;
  hasAnyRecord: boolean;
  isCurrentWeek: boolean;
  latestRecordDate: string | null;
  prevWeekTotalAmountYen: number | null;
  today: string;
};

/** 表示中の週の支出と前週の支出を比べ、責めない穏やかな1行の概況文を返す。 */
export function buildDashboardWeekOverview({
  count,
  currentTotalAmountYen,
  hasAnyRecord,
  isCurrentWeek,
  latestRecordDate,
  prevWeekTotalAmountYen,
  today,
}: DashboardWeekOverviewInput): string {
  if (!hasAnyRecord) {
    if (!isCurrentWeek) {
      return "この週は記録がありません";
    }
    const canReadReceiptsTogether =
      latestRecordDate !== null && latestRecordDate <= addDays(today, -BATCH_RECEIPT_HINT_DAYS);
    return canReadReceiptsTogether
      ? `${EMPTY_WEEK_OVERVIEW}。溜まったレシートはまとめて読み取れます`
      : EMPTY_WEEK_OVERVIEW;
  }

  if (prevWeekTotalAmountYen === null) {
    if (count === 0) {
      return isCurrentWeek ? "今週はまだ支出の記録がありません" : "この週は支出の記録がありません";
    }
    return "先週の記録がないため、比較データはまだありません";
  }

  if (prevWeekTotalAmountYen === 0 && count === 0 && currentTotalAmountYen === 0) {
    return isCurrentWeek
      ? "今週・先週とも支出はまだありません"
      : "この週と先週は支出の記録がありません";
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
