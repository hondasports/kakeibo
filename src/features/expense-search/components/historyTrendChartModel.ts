import type { HistoryTrendPoint } from "../../../../lib/domain/expenseSearch/analytics";
import { yenAxisTickLabels } from "../../../utils/chartAxisLayout";
import { formatDateForDisplay } from "../../../utils/date";

/** 推移点の期間表示名を返す。 */
export function historyTrendPointLabel(point: HistoryTrendPoint): string {
  if (point.granularity === "day") {
    return formatDateForDisplay(point.startDate);
  }
  if (point.granularity === "month") {
    return point.startDate.slice(0, 7).replace("-", "/");
  }
  return `${formatDateForDisplay(point.startDate)}〜${formatDateForDisplay(point.endDate)}`;
}

/** 推移グラフの描画用データを導出する。 */
export function buildHistoryTrendChartModel(points: HistoryTrendPoint[]) {
  const hasData = points.some((point) => point.totalExpenseYen > 0 || point.totalIncomeYen > 0);
  const axisMaxYen = points.reduce(
    (max, point) => Math.max(max, point.totalExpenseYen, point.totalIncomeYen),
    0,
  );
  return {
    axisMaxYen,
    dataset: points.map((point) => ({
      label: historyTrendPointLabel(point),
      expense: point.totalExpenseYen,
      income: point.totalIncomeYen,
    })),
    hasData,
    yAxisTickLabels: yenAxisTickLabels(axisMaxYen),
  };
}
