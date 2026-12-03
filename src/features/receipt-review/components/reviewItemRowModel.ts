import type { ReviewItemValues } from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import type { ReviewGuidanceItem } from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";
import { formatYen } from "../../../../lib/domain/common/currency";
import {
  formatTaxRateLabel,
  getAmountBasisLabel,
} from "../../../../lib/domain/aiExpenseDrafts/receiptTaxLabels";

/** 明細金額の表示文字列を返す。 */
export function reviewItemAmountLabel(item: ReviewItemValues): string {
  const trimmed = item.amountYen.trim();
  if (trimmed === "") return "未入力";
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? formatYen(parsed) : `${trimmed}円`;
}

/** 税率と税込/税抜の表示文字列を返す。 */
export function reviewItemTaxLabel(item: ReviewItemValues): string {
  return `${formatTaxRateLabel(item.taxRatePercent)}・${getAmountBasisLabel(item.amountBasis ?? "unknown")}`;
}

/** 明細の補足情報を1行へ連結する。 */
export function buildReviewItemSupplementary({
  categoryName,
  confirmationStatusLabel,
  discount,
  item,
  targetName,
}: {
  categoryName?: string;
  confirmationStatusLabel: string | undefined;
  discount: boolean;
  item: ReviewItemValues;
  targetName?: string;
}): string {
  return [
    categoryName ?? "カテゴリ未設定",
    reviewItemTaxLabel(item),
    confirmationStatusLabel,
    discount ? `割引対象：${targetName ?? "未確定"}` : undefined,
  ]
    .filter(Boolean)
    .join(" ・ ");
}

/** 修正必須表示の有無と文言を導出する。 */
export function resolveReviewItemIssueState(issues: ReviewGuidanceItem[]) {
  const hasRequired = issues.some((issue) => issue.required);
  return {
    hasRequired,
    issueLabel: hasRequired ? ("修正必須" as const) : undefined,
  };
}
