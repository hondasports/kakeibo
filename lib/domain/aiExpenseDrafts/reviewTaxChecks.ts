import { taxSummaryEvidenceLines } from "../receipt/tax/summaryEvidence";
import type { ReceiptLineClassification, ReceiptRawObservation } from "../receipt/observations";
import type { AmountBasis, TaxMode, TaxRatePercent } from "../receipt/tax/types";
import type { AiExpenseDraft, ReviewItemValues } from "./reviewTypes";
import { isDiscountLine } from "../receipt/discountItems";
import { buildTaxContextFromReviewItem } from "./receiptItemTaxViewModel";
import { matchTaxSummaryItems } from "../receipt/tax/taxAmountBasis";
import { isVerifiedTaxSummaryStatus } from "../receipt/tax/taxSummaryConsistency";
import type {
  ReviewBlockerCode,
  ReviewCheckStatus,
  ReviewMatchKind,
  TaxSummary,
} from "./reviewCheckUtils";
import {
  REVIEW_BLOCKER_REASONS,
  effectiveTaxRateOf,
  itemPrintedYen,
  summaryAmountBasis,
} from "./reviewCheckUtils";

type ReviewTaxRateRow = {
  taxRatePercent: TaxRatePercent;
  taxMode?: TaxMode;
  taxableAmountBasis?: AmountBasis;
  /** 印字された税率別対象額。サマリが無い税率では undefined */
  printedYen?: number;
  sourceLabel?: string;
  /** 同じ税込／税抜基準で集計した明細側の印字額合計 */
  currentYen?: number;
  status: ReviewCheckStatus;
  matchKind?: ReviewMatchKind;
  /** 現在 − 印字。0以外のとき不一致 */
  differenceYen?: number;
  reason?: string;
  blockerCode?: ReviewBlockerCode;
  affectedItemIds?: string[];
};

export type ReviewTaxRateCheck = {
  status: ReviewCheckStatus;
  rows: ReviewTaxRateRow[];
  /** 全行比較不能にする理由（割引対象・税率の未確定など） */
  reason?: string;
  blockerCode?: ReviewBlockerCode;
  affectedItemIds?: string[];
  /** 修正・確認を促すジャンプ先（セクションまたは明細id） */
  focusTarget?: string;
};

type BuildTaxRateCheckArgs = {
  items: ReviewItemValues[];
  taxSummaries?: AiExpenseDraft["taxSummaries"];
  rawObservation?: ReceiptRawObservation;
  receiptLineClassifications?: ReceiptLineClassification[];
  taxModelActive?: boolean;
};

type GlobalTaxCheckState = {
  reason?: string;
  blockerCode?: ReviewBlockerCode;
  affectedItemIds: string[];
  focusTarget?: string;
};

type SummaryRowContext = {
  items: ReviewItemValues[];
  rawObservation?: ReceiptRawObservation;
  receiptLineClassifications?: ReceiptLineClassification[];
  summaryCount: number;
  global: GlobalTaxCheckState;
};

function hasDirectPrintEvidence(
  summary: TaxSummary,
  rawObservation: ReceiptRawObservation | undefined,
  singleSummary: boolean,
  classifications?: ReceiptLineClassification[],
): boolean {
  return (
    rawObservation?.source === "ai_ocr" &&
    taxSummaryEvidenceLines(rawObservation.lines, summary.taxRatePercent, "target", {
      singleSummary,
      classifications,
    }).some((line) => line.amountYen === summary.taxableAmountYen)
  );
}

function analyzeGlobalTaxCheckState(
  items: ReviewItemValues[],
  taxModelActive: boolean,
): GlobalTaxCheckState {
  const untargetedDiscount = taxModelActive
    ? items.find(
        (item) => isDiscountLine(item.itemName, item.lineType) && !item.discountTargetItemId,
      )
    : undefined;
  const unresolved = taxModelActive
    ? items.filter((item) => buildTaxContextFromReviewItem(item).status === "unresolved")
    : [];
  const reason = untargetedDiscount
    ? "割引対象の商品が未確定のため、税率別に集計できません"
    : unresolved.length > 0
      ? `「${unresolved[0].itemName || "名称未設定"}」など税設定の確認が必要な明細があります`
      : items.length === 0
        ? REVIEW_BLOCKER_REASONS.missingItems
        : undefined;
  const blockerCode: ReviewBlockerCode | undefined =
    untargetedDiscount || unresolved.length > 0
      ? "unresolved-tax"
      : items.length === 0
        ? "missing-items"
        : undefined;
  const affectedItemIds = untargetedDiscount
    ? [untargetedDiscount.id]
    : unresolved.length > 0
      ? unresolved.map((item) => item.id)
      : [];
  return {
    reason,
    blockerCode,
    affectedItemIds,
    focusTarget:
      untargetedDiscount?.id ??
      unresolved[0]?.id ??
      (items.length === 0 ? "reference" : reason ? "items" : undefined),
  };
}

function missingTaxSummaryCheck(
  args: BuildTaxRateCheckArgs,
  global: GlobalTaxCheckState,
): ReviewTaxRateCheck {
  // 商品の税率が未確定なら集計が無いのは当然で、ユーザーが直す先は商品の入力欄。
  if (global.blockerCode === "unresolved-tax") {
    return {
      status: "uncomparable",
      rows: [],
      reason: global.reason,
      blockerCode: global.blockerCode,
      affectedItemIds: global.affectedItemIds,
      focusTarget: global.focusTarget,
    };
  }
  return {
    status: "uncomparable",
    rows: [],
    reason: "税率別の対象額が読み取れていません",
    blockerCode: "missing-tax-summary",
    affectedItemIds: args.items.map((item) => item.id),
    focusTarget: args.rawObservation?.lines?.length ? "reference" : "items",
  };
}

function sourceLabelForSummary(summary: TaxSummary, context: SummaryRowContext): string {
  if (summary.valueOrigin?.source === "user") return "ユーザー修正";
  if (summary.valueOrigin?.source === "items") return "商品から計算";
  return hasDirectPrintEvidence(
    summary,
    context.rawObservation,
    context.summaryCount === 1,
    context.receiptLineClassifications,
  )
    ? "OCR原文"
    : "出所未確認の対象額";
}

function summaryRowBase(summary: TaxSummary, context: SummaryRowContext) {
  return {
    taxRatePercent: summary.taxRatePercent,
    taxMode: summary.taxMode,
    taxableAmountBasis: summaryAmountBasis(summary),
    printedYen: summary.taxableAmountYen,
    sourceLabel: sourceLabelForSummary(summary, context),
  };
}

function itemIdsAtRate(items: ReviewItemValues[], taxRatePercent: TaxRatePercent) {
  return items
    .filter((item) => effectiveTaxRateOf(item, items) === taxRatePercent)
    .map((item) => item.id);
}

function evidenceWarningRow(
  base: ReturnType<typeof summaryRowBase>,
  summary: TaxSummary,
  items: ReviewItemValues[],
): ReviewTaxRateRow {
  const warnings = summary.warnings ?? [];
  return {
    ...base,
    status: "uncomparable",
    reason: warnings.includes("contradictory_receipt_tax_evidence")
      ? "商品の金額・税込／税抜・税率をレシートと照合してください"
      : "税額の根拠が不足しています。商品とレシート画像を確認してください",
    blockerCode: "unverified-tax-summary",
    affectedItemIds: itemIdsAtRate(items, summary.taxRatePercent),
  };
}

function unverifiedSummaryRow(
  base: ReturnType<typeof summaryRowBase>,
  summary: TaxSummary,
  items: ReviewItemValues[],
): ReviewTaxRateRow {
  return {
    ...base,
    status: "uncomparable",
    reason: "税内訳が未検証のため、税率別の対象額を比較できません",
    blockerCode: "unverified-tax-summary",
    affectedItemIds: itemIdsAtRate(items, summary.taxRatePercent),
  };
}

function basisConflictRow(
  base: ReturnType<typeof summaryRowBase>,
  conflictingItems: ReviewItemValues[],
): ReviewTaxRateRow {
  return {
    ...base,
    status: "uncomparable",
    reason: REVIEW_BLOCKER_REASONS.basisConflict,
    blockerCode: "basis-conflict",
    affectedItemIds: conflictingItems.map((item) => item.id),
  };
}

function missingAmountRow(
  base: ReturnType<typeof summaryRowBase>,
  bucket: ReviewItemValues[],
): ReviewTaxRateRow {
  return {
    ...base,
    status: "uncomparable",
    reason: REVIEW_BLOCKER_REASONS.missingAmount,
    blockerCode: "missing-amount",
    affectedItemIds: bucket
      .filter((item) => itemPrintedYen(item) === undefined)
      .map((item) => item.id),
  };
}

function matchedOrMismatchedRow(
  base: ReturnType<typeof summaryRowBase>,
  summary: TaxSummary,
  bucket: ReviewItemValues[],
  conflictingItems: ReviewItemValues[],
  basisMatch: boolean,
  context: SummaryRowContext,
): ReviewTaxRateRow {
  const currentYen =
    conflictingItems.length > 0 && basisMatch
      ? summary.taxableAmountYen
      : bucket.reduce((sum, item) => sum + (itemPrintedYen(item) ?? 0), 0);
  const differenceYen = currentYen - summary.taxableAmountYen;
  if (differenceYen === 0)
    return { ...base, currentYen, differenceYen, status: "matched", matchKind: "exact" };
  const approxAllowed = !hasDirectPrintEvidence(
    summary,
    context.rawObservation,
    context.summaryCount === 1,
    context.receiptLineClassifications,
  );
  if (approxAllowed && Math.abs(differenceYen) === 1)
    return { ...base, currentYen, differenceYen, status: "matched", matchKind: "approx" };
  return { ...base, currentYen, differenceYen, status: "mismatch" };
}

function compareSummaryToItems(
  base: ReturnType<typeof summaryRowBase>,
  summary: TaxSummary,
  context: SummaryRowContext,
): ReviewTaxRateRow {
  const basis = summaryAmountBasis(summary);
  const bucket = context.items.filter(
    (item) => effectiveTaxRateOf(item, context.items) === summary.taxRatePercent,
  );
  const conflictingItems = bucket.filter(
    (item) =>
      (item.amountBasis === "tax_included" || item.amountBasis === "tax_excluded") &&
      item.amountBasis !== basis,
  );
  const basisMatch = Boolean(
    matchTaxSummaryItems(
      summary,
      bucket.map((item) => ({
        amountBasis: item.amountBasis ?? "unknown",
        printedAmountYen: itemPrintedYen(item) ?? Number.NaN,
      })),
    ),
  );
  if (conflictingItems.length > 0 && !basisMatch) return basisConflictRow(base, conflictingItems);
  const printedAmounts = bucket.map(itemPrintedYen);
  if (printedAmounts.some((amount) => amount === undefined)) return missingAmountRow(base, bucket);
  return matchedOrMismatchedRow(base, summary, bucket, conflictingItems, basisMatch, context);
}

/** 税率別サマリ1件と明細側の一致状態を判定する。 */
function buildSummaryRow(summary: TaxSummary, context: SummaryRowContext): ReviewTaxRateRow {
  const base = summaryRowBase(summary, context);
  if (context.global.reason) {
    return {
      ...base,
      status: "uncomparable",
      reason: context.global.reason,
      blockerCode: context.global.blockerCode,
      affectedItemIds: context.global.affectedItemIds,
    };
  }
  if (
    summary.warnings?.includes("contradictory_receipt_tax_evidence") ||
    summary.warnings?.includes("unresolved_receipt_tax_evidence")
  )
    return evidenceWarningRow(base, summary, context.items);
  if (summary.status !== undefined && !isVerifiedTaxSummaryStatus(summary.status))
    return unverifiedSummaryRow(base, summary, context.items);
  if (base.taxableAmountBasis === "unknown") {
    return {
      ...base,
      status: "uncomparable",
      reason: "対象額の税込／税抜が未確定です",
      blockerCode: "unresolved-tax",
    };
  }
  return compareSummaryToItems(base, summary, context);
}

function missingSummaryRows(items: ReviewItemValues[], summaries: TaxSummary[]) {
  const summaryRates = new Set(summaries.map((summary) => summary.taxRatePercent));
  const extraRates = new Set<TaxRatePercent>();
  for (const item of items) {
    const rate = effectiveTaxRateOf(item, items);
    if (rate !== null && rate !== 0 && !summaryRates.has(rate)) extraRates.add(rate);
  }
  return [...extraRates]
    .sort((a, b) => a - b)
    .map((rate) => {
      const bucket = items.filter((item) => effectiveTaxRateOf(item, items) === rate);
      const printedAmounts = bucket.map(itemPrintedYen);
      return {
        taxRatePercent: rate,
        currentYen: printedAmounts.every((amount) => amount !== undefined)
          ? printedAmounts.reduce((sum, amount) => sum + (amount ?? 0), 0)
          : undefined,
        status: "uncomparable" as const,
        reason: "印字の対象額が読み取れていません",
        blockerCode: "missing-tax-summary" as const,
        affectedItemIds: bucket.map((item) => item.id),
      };
    });
}

function summarizeTaxRateRows(
  rows: ReviewTaxRateRow[],
  global: GlobalTaxCheckState,
): ReviewTaxRateCheck {
  const status: ReviewCheckStatus = rows.some((row) => row.status === "mismatch")
    ? "mismatch"
    : rows.some((row) => row.status === "uncomparable")
      ? "uncomparable"
      : "matched";
  const firstUncomparableRow = rows.find((row) => row.status === "uncomparable");
  return {
    status,
    rows,
    reason: global.reason ?? firstUncomparableRow?.reason,
    blockerCode: global.blockerCode ?? firstUncomparableRow?.blockerCode,
    affectedItemIds:
      global.affectedItemIds.length > 0
        ? global.affectedItemIds
        : firstUncomparableRow?.affectedItemIds,
    focusTarget:
      global.focusTarget ??
      firstUncomparableRow?.affectedItemIds?.[0] ??
      (rows.some((row) => row.status !== "matched") ? "items" : undefined),
  };
}

/** 明細と税率別サマリの突き合わせ結果を組み立てる。 */
export function buildTaxRateCheck(args: BuildTaxRateCheckArgs): ReviewTaxRateCheck {
  const summaries = args.taxSummaries ?? [];
  const global = analyzeGlobalTaxCheckState(args.items, args.taxModelActive ?? true);
  if (summaries.length === 0) return missingTaxSummaryCheck(args, global);

  const context: SummaryRowContext = {
    items: args.items,
    rawObservation: args.rawObservation,
    receiptLineClassifications: args.receiptLineClassifications,
    summaryCount: summaries.length,
    global,
  };
  const rows = summaries.map((summary) => buildSummaryRow(summary, context));
  if (!global.reason) rows.push(...missingSummaryRows(args.items, summaries));
  return summarizeTaxRateRows(rows, global);
}
