import type {
  AmountBasis,
  TaxResolutionSource,
  TaxSummaryConsistencyReason,
} from "../receipt/tax/types";
import { formatYen } from "../common/currency";

const TAX_RESOLUTION_SOURCE_LABELS = {
  item_explicit: "レシート明細に税率表記があります",
  single_summary: "レシート小計と商品合計が一致しました",
  summary_reconciliation: "レシート小計との照合で判定しました",
  remaining_summary: "他の税率区分を除いた残額と一致しました",
  marker_reconciled: "レシート記号と小計が一致しました",
  paid_total_reconciliation: "お支払いと商品合計の差から外税として判定しました",
} satisfies Record<TaxResolutionSource, string>;

const AMOUNT_BASIS_LABELS = {
  tax_included: "税込",
  tax_excluded: "税抜",
  unknown: "不明",
} satisfies Record<AmountBasis, string>;

const TAX_SUMMARY_CONFLICT_LABELS: Record<TaxSummaryConsistencyReason, string> = {
  included_mode_with_tax_excluded_basis:
    "内税として読み取りましたが、対象額は税抜として読み取られています",
  external_mode_with_tax_included_basis:
    "外税として読み取りましたが、対象額は税込として読み取られています",
  tax_summary_amount_mismatch:
    "レシートの金額が一致しません。商品の金額・税込／税抜・税率を確認してください",
  tax_included_amount_mismatch:
    "レシートの金額が一致しません。商品の金額・税込／税抜・税率を確認してください",
  reconciled_to_included: "税込対象額として再解釈しました",
  reconciled_to_external: "税抜対象額として再解釈しました",
  mixed_tax_mode: "内税と外税が混在しています",
  unresolved_tax_summary: "税率別集計の読み取り内容を確認してください",
};

export function getTaxResolutionSourceLabel(source: TaxResolutionSource): string {
  return TAX_RESOLUTION_SOURCE_LABELS[source];
}

export function getAmountBasisLabel(amountBasis: AmountBasis): string {
  return AMOUNT_BASIS_LABELS[amountBasis];
}

export function getTaxSummaryConflictLabel(reason: TaxSummaryConsistencyReason): string {
  return TAX_SUMMARY_CONFLICT_LABELS[reason];
}

export function formatTaxRateLabel(taxRatePercent: 0 | 8 | 10 | null | undefined): string {
  if (taxRatePercent === null || taxRatePercent === undefined) {
    return "未設定";
  }
  return `${taxRatePercent}%`;
}

export function formatYenLabel(amountYen: number | undefined): string {
  if (amountYen === undefined) {
    return "—";
  }
  return formatYen(amountYen);
}
