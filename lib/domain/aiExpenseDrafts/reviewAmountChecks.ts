import type { AiExpenseDraft, ReviewItemValues } from "./reviewTypes";
import { distinctTaxSummaryAmounts } from "../receipt/tax/taxAmountBasis";
import { isVerifiedTaxSummaryStatus } from "../receipt/tax/taxSummaryConsistency";
import { buildTaxContextFromReviewItem } from "./receiptItemTaxViewModel";
import type { ReviewBlockerCode, ReviewCheckStatus } from "./reviewCheckUtils";
import {
  REVIEW_BLOCKER_REASONS,
  effectiveTaxRateOf,
  findBasisConflicts,
  itemComparableYen,
  itemPrintedYen,
  summaryAmountBasis,
} from "./reviewCheckUtils";
/** external = 外税2段階比較、direct = 明細合計と支払額の直接比較 */
export type ReviewAmountCheckVariant = "external" | "direct";

export type ReviewAmountCheck = {
  status: ReviewCheckStatus;
  variant: ReviewAmountCheckVariant;
  paidTotalYen?: number;
  /** 明細の印字額合計（外税時の税抜小計との比較用） */
  itemsPrintedTotalYen?: number;
  /** 支払額との直接比較に使う合計（税込正規化を優先。比較不能な明細があるときは undefined） */
  itemsComparableTotalYen?: number;
  /** 外税時に印字された税抜小計（Σ対象額） */
  printedSubtotalYen?: number;
  /** 外税時に印字された税額合計 */
  printedTaxYen?: number;
  /** 外税時の 小計＋税額 */
  expectedPaidYen?: number;
  mismatchStep?: "itemsVsSubtotal" | "subtotalTaxVsPaid" | "itemsVsPaid";
  /** 計算値 − 印字値（または支払額）。0以外のとき不一致 */
  differenceYen?: number;
  /** 比較不能の理由 */
  reason?: string;
  blockerCode?: ReviewBlockerCode;
  affectedItemIds?: string[];
  /** 修正・確認を促すジャンプ先（セクションまたは明細id） */
  focusTarget?: string;
};

type AmountCheckArgs = {
  items: ReviewItemValues[];
  paidTotalYen?: number;
  taxSummaries?: AiExpenseDraft["taxSummaries"];
};

type ItemAmountTotals = {
  itemsPrintedTotalYen: number;
  itemsComparableTotalYen: number | undefined;
};

/** 外税2段階比較を使える税内訳か判定する。 */
function shouldUseExternalAmountCheck(
  items: ReviewItemValues[],
  summaries: NonNullable<AmountCheckArgs["taxSummaries"]>,
) {
  return (
    summaries.length > 0 &&
    !items.some((item) => item.amountBasis === "tax_included") &&
    summaries.every(
      (summary) =>
        summaryAmountBasis(summary) === "tax_excluded" &&
        (summary.taxMode === "external" || summary.taxMode === "unknown"),
    )
  );
}

/** 比較開始前の未確定条件を順に検査する。 */
function findPrecomparisonFailure(
  args: AmountCheckArgs,
  variant: ReviewAmountCheckVariant,
  paidTotalYen: number | undefined,
  summaries: NonNullable<AmountCheckArgs["taxSummaries"]>,
): ReviewAmountCheck | null {
  if (paidTotalYen === undefined || !Number.isFinite(paidTotalYen))
    return {
      status: "uncomparable",
      variant,
      paidTotalYen,
      reason: "支払額が未確定です",
      blockerCode: "missing-paid-total",
      focusTarget: "amountYen",
    };
  if (args.items.length === 0)
    return {
      status: "uncomparable",
      variant,
      paidTotalYen,
      reason: REVIEW_BLOCKER_REASONS.missingItems,
      blockerCode: "missing-items",
      focusTarget: "items",
    };
  const missingAmount = args.items.find((item) => itemPrintedYen(item) === undefined);
  if (missingAmount)
    return {
      status: "uncomparable",
      variant,
      paidTotalYen,
      reason: REVIEW_BLOCKER_REASONS.missingAmount,
      blockerCode: "missing-amount",
      affectedItemIds: [missingAmount.id],
      focusTarget: missingAmount.id,
    };

  const basisConflicts = findBasisConflicts(args.items, summaries);
  if (basisConflicts.length > 0)
    return {
      status: "uncomparable",
      variant,
      paidTotalYen,
      reason: REVIEW_BLOCKER_REASONS.basisConflict,
      blockerCode: "basis-conflict",
      affectedItemIds: basisConflicts.map((item) => item.id),
      focusTarget: basisConflicts[0].id,
    };
  return null;
}

/** 明細の印字額合計と支払比較用合計を計算する。 */
function calculateItemAmountTotals(items: ReviewItemValues[]): ItemAmountTotals {
  const itemsPrintedTotalYen = items.reduce((sum, item) => sum + (itemPrintedYen(item) ?? 0), 0);
  // 税込換算できない明細が1件でもあれば合計は確定できない。欠損を0円扱いしない。
  const itemsComparableTotalYen = items.reduce<number | undefined>((sum, item) => {
    const amount = itemComparableYen(item);
    return sum === undefined || amount === undefined ? undefined : sum + amount;
  }, 0);
  return { itemsPrintedTotalYen, itemsComparableTotalYen };
}

/** 税内訳が未検証のときの外税比較不能結果を組み立てる。 */
function buildUnverifiedExternalAmountCheck({
  items,
  paidTotalYen,
  totals,
}: {
  items: ReviewItemValues[];
  paidTotalYen: number;
  totals: ItemAmountTotals;
}): ReviewAmountCheck {
  return {
    status: "uncomparable",
    variant: "external",
    paidTotalYen,
    itemsPrintedTotalYen: totals.itemsPrintedTotalYen,
    itemsComparableTotalYen: totals.itemsComparableTotalYen,
    reason: "税内訳が未検証のため、金額を比較できません",
    blockerCode: "unverified-tax-summary",
    affectedItemIds: items.map((item) => item.id),
    focusTarget: "items",
  };
}

/** 重複を除いた税内訳から印字小計・税額・支払期待額を計算する。 */
function calculatePrintedTaxTotals(summaries: NonNullable<AmountCheckArgs["taxSummaries"]>) {
  const calculationSummaries = distinctTaxSummaryAmounts(summaries);
  const printedSubtotalYen = calculationSummaries.reduce(
    (sum, summary) => sum + summary.taxableAmountYen,
    0,
  );
  const printedTaxYen = calculationSummaries.reduce((sum, summary) => sum + summary.taxYen, 0);
  return {
    printedSubtotalYen,
    printedTaxYen,
    expectedPaidYen: printedSubtotalYen + printedTaxYen,
  };
}

/** 外税レシートの 明細→小計→支払額 の2段階比較を行う。 */
function buildExternalAmountCheck({
  items,
  paidTotalYen,
  summaries,
  totals,
}: {
  items: ReviewItemValues[];
  paidTotalYen: number;
  summaries: NonNullable<AmountCheckArgs["taxSummaries"]>;
  totals: ItemAmountTotals;
}): ReviewAmountCheck {
  const variant = "external" as const;
  const { itemsPrintedTotalYen, itemsComparableTotalYen } = totals;
  if (
    summaries.some(
      (summary) => summary.status !== undefined && !isVerifiedTaxSummaryStatus(summary.status),
    )
  )
    return buildUnverifiedExternalAmountCheck({ items, paidTotalYen, totals });
  const { printedSubtotalYen, printedTaxYen, expectedPaidYen } =
    calculatePrintedTaxTotals(summaries);
  const base = {
    variant,
    paidTotalYen,
    itemsPrintedTotalYen,
    itemsComparableTotalYen,
    printedSubtotalYen,
    printedTaxYen,
    expectedPaidYen,
  } as const;
  const subtotalGap = itemsPrintedTotalYen - printedSubtotalYen;
  if (subtotalGap !== 0)
    return {
      ...base,
      status: "mismatch",
      mismatchStep: "itemsVsSubtotal",
      differenceYen: subtotalGap,
      focusTarget: "items",
    };
  const paidGap = expectedPaidYen - paidTotalYen;
  if (paidGap !== 0)
    return {
      ...base,
      status: "mismatch",
      mismatchStep: "subtotalTaxVsPaid",
      differenceYen: paidGap,
      focusTarget: "amountYen",
    };
  return { ...base, status: "matched" };
}

/** 税込換算できない明細があるときの比較不能結果を組み立てる。 */
function buildUnresolvedDirectAmountCheck({
  items,
  paidTotalYen,
  summaries,
  totals,
  uncertainItem,
}: {
  items: ReviewItemValues[];
  paidTotalYen: number;
  summaries: NonNullable<AmountCheckArgs["taxSummaries"]>;
  totals: ItemAmountTotals;
  uncertainItem: ReviewItemValues | undefined;
}): ReviewAmountCheck {
  const { itemsPrintedTotalYen } = totals;
  const uncertainItems = items.filter((item) => itemComparableYen(item) === undefined);
  const summaryBlocked =
    uncertainItems.length > 0 &&
    uncertainItems.every(
      (item) =>
        item.taxAllocationStatus === "unallocated" &&
        buildTaxContextFromReviewItem(item).status === "resolved" &&
        summaries.some(
          (summary) =>
            summary.taxRatePercent === effectiveTaxRateOf(item, items) &&
            summary.status !== undefined &&
            !isVerifiedTaxSummaryStatus(summary.status),
        ),
    );
  return {
    status: "uncomparable",
    variant: "direct",
    paidTotalYen,
    itemsPrintedTotalYen,
    reason: summaryBlocked
      ? "税内訳が未検証のため、金額を比較できません"
      : "税設定・登録額の確認が必要な明細があるため、支払額と比較できません",
    blockerCode: summaryBlocked ? "unverified-tax-summary" : "unresolved-tax",
    affectedItemIds: uncertainItems.map((item) => item.id),
    focusTarget: uncertainItem?.id,
  };
}

/** 税込換算済みの明細合計を支払額と直接比較する。 */
function buildDirectAmountCheck({
  items,
  paidTotalYen,
  summaries,
  totals,
}: {
  items: ReviewItemValues[];
  paidTotalYen: number;
  summaries: NonNullable<AmountCheckArgs["taxSummaries"]>;
  totals: ItemAmountTotals;
}): ReviewAmountCheck {
  const variant = "direct" as const;
  const { itemsPrintedTotalYen, itemsComparableTotalYen } = totals;
  // 税込基準が未確定の明細（税抜かつ未配分、基準不明など）を支払額と比較しない
  const uncertainItem = items.find((item) => itemComparableYen(item) === undefined);
  if (uncertainItem || itemsComparableTotalYen === undefined) {
    return buildUnresolvedDirectAmountCheck({
      items,
      paidTotalYen,
      summaries,
      totals,
      uncertainItem,
    });
  }

  const differenceYen = itemsComparableTotalYen - paidTotalYen;
  const base = { variant, paidTotalYen, itemsComparableTotalYen, itemsPrintedTotalYen };
  if (differenceYen !== 0)
    return {
      ...base,
      status: "mismatch",
      mismatchStep: "itemsVsPaid",
      differenceYen,
      focusTarget: "items",
    };
  return { ...base, status: "matched" };
}

/** 明細合計とレシート税内訳・支払額の突き合わせ結果を組み立てる。 */
export function buildAmountCheck(args: AmountCheckArgs): ReviewAmountCheck {
  const summaries = args.taxSummaries ?? [];
  const paidTotalYen = args.paidTotalYen;
  const external = shouldUseExternalAmountCheck(args.items, summaries);
  const variant: ReviewAmountCheckVariant = external ? "external" : "direct";
  const precomparisonFailure = findPrecomparisonFailure(args, variant, paidTotalYen, summaries);
  if (precomparisonFailure) return precomparisonFailure;
  const totals = calculateItemAmountTotals(args.items);
  return external
    ? buildExternalAmountCheck({
        items: args.items,
        paidTotalYen: paidTotalYen!,
        summaries,
        totals,
      })
    : buildDirectAmountCheck({ items: args.items, paidTotalYen: paidTotalYen!, summaries, totals });
}

/** 印字対象額が直接読み取れている証拠。無い場合は逆算由来の可能性として±1円を許容する。 */
