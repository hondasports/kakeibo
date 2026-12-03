import type {
  AmountBasis,
  ExtractedReceiptItem,
  ExtractedTaxSummary,
  TaxContextResolution,
  TaxEvidence,
  TaxRatePercent,
  TaxResolutionSource,
} from "./types";

function resolveBasis(summary: ExtractedTaxSummary): AmountBasis {
  if (summary.taxableAmountBasis !== "unknown") return summary.taxableAmountBasis;
  if (summary.taxMode === "external") return "tax_excluded";
  if (summary.taxMode === "included") return "tax_included";
  return "unknown";
}

function resolved(
  summary: ExtractedTaxSummary,
  source: TaxResolutionSource,
): TaxContextResolution | undefined {
  const amountBasis = resolveBasis(summary);
  if (amountBasis === "unknown") return undefined;
  return { status: "resolved", taxRatePercent: summary.taxRatePercent, amountBasis, source };
}

function itemTotal(items: ExtractedReceiptItem[], indexes: number[]) {
  return indexes.reduce((sum, index) => sum + items[index].printedAmountYen, 0);
}

function findUniqueSubset(
  items: ExtractedReceiptItem[],
  indexes: number[],
  target: number,
): number[] | undefined {
  if (target === 0) return undefined;
  const monetaryIndexes = indexes.filter((index) => items[index].printedAmountYen !== 0);
  let states = new Map<number, { count: 1 | 2; indexes: number[] }>([
    [0, { count: 1, indexes: [] }],
  ]);
  for (const itemIndex of monetaryIndexes) {
    const next = new Map(
      [...states].map(([sum, state]) => [sum, { count: state.count, indexes: [...state.indexes] }]),
    );
    for (const [sum, state] of states) {
      const newSum = sum + items[itemIndex].printedAmountYen;
      const existing = next.get(newSum);
      if (!existing) {
        next.set(newSum, { count: state.count, indexes: [...state.indexes, itemIndex] });
      } else {
        next.set(newSum, { count: 2, indexes: [...existing.indexes] });
      }
    }
    if (next.size > 20_000) return undefined;
    states = next;
  }
  const match = states.get(target);
  return match?.count === 1 && match.indexes.length > 0 ? match.indexes : undefined;
}

type ResolveTaxContextArgs = {
  amountYen: number;
  items: ExtractedReceiptItem[];
  taxSummaries: ExtractedTaxSummary[];
  evidence: TaxEvidence[];
};

type CanInferFromSummary = (summary: ExtractedTaxSummary, index: number) => boolean;

/** 全明細を未解決の税コンテキストで初期化する。 */
function initialTaxContexts(items: ExtractedReceiptItem[]): TaxContextResolution[] {
  return items.map((item) => ({
    status: "unresolved",
    taxRatePercent: item.taxRatePercent,
    amountBasis: item.amountBasis,
    reasons: [],
  }));
}

/** 推定に使える単一税率サマリだけを抽出する。 */
function selectInferenceSummaries(taxSummaries: ExtractedTaxSummary[]) {
  const processableSummaries = taxSummaries.filter(
    (summary) =>
      summary.status === undefined ||
      summary.status === "verified" ||
      summary.status === "coherent",
  );
  // 同率の税込・税抜併記は計算に使えても、未確定明細の価格区分を一意に示さない。
  return processableSummaries.filter(
    (summary) =>
      processableSummaries.filter((other) => other.taxRatePercent === summary.taxRatePercent)
        .length === 1,
  );
}

/** 明細が指定した税サマリの税率・価格区分と矛盾しないか判定する。 */
function createCanInferFrom(items: ExtractedReceiptItem[]): CanInferFromSummary {
  return (summary, index) => {
    const item = items[index];
    return (
      (item.taxRatePercent === null || item.taxRatePercent === summary.taxRatePercent) &&
      (item.amountBasis === "unknown" || item.amountBasis === resolveBasis(summary))
    );
  };
}

/** 明細の明示設定と直接対応する税サマリを確定する。 */
function resolveExplicitAndMatchingItems(
  items: ExtractedReceiptItem[],
  contexts: TaxContextResolution[],
  inferenceSummaries: ExtractedTaxSummary[],
) {
  items.forEach((item, index) => {
    if (item.taxRatePercent === null) return;
    const matching = inferenceSummaries.filter(
      (summary) => summary.taxRatePercent === item.taxRatePercent,
    );
    const basis = item.amountBasis;
    if (basis !== "unknown") {
      contexts[index] = {
        status: "resolved",
        taxRatePercent: item.taxRatePercent,
        amountBasis: basis,
        source: "item_explicit",
      };
    } else if (matching.length === 1) {
      const context = resolved(matching[0], "summary_reconciliation");
      if (context) contexts[index] = context;
    }
  });
}

/** マーカー凡例から矛盾しない明細別税率だけを集める。 */
function collectMarkerRates(evidence: TaxEvidence[]) {
  const markerRates = new Map<number, TaxRatePercent>();
  const conflictedMarkerIndexes = new Set<number>();
  for (const entry of evidence) {
    if (entry.type !== "marker_legend" || entry.interpretedTaxRatePercent === undefined) continue;
    if (conflictedMarkerIndexes.has(entry.itemIndex)) continue;
    const previous = markerRates.get(entry.itemIndex);
    if (previous === undefined || previous === entry.interpretedTaxRatePercent) {
      markerRates.set(entry.itemIndex, entry.interpretedTaxRatePercent);
    } else {
      markerRates.delete(entry.itemIndex);
      conflictedMarkerIndexes.add(entry.itemIndex);
    }
  }
  return markerRates;
}

function unresolvedIndexes(items: ExtractedReceiptItem[], contexts: TaxContextResolution[]) {
  return items.map((_, index) => index).filter((index) => contexts[index].status === "unresolved");
}

/** マーカー税率の明細合計と税サマリが一致する明細を確定する。 */
function resolveMarkerReconciledItems(
  items: ExtractedReceiptItem[],
  contexts: TaxContextResolution[],
  inferenceSummaries: ExtractedTaxSummary[],
  markerRates: Map<number, TaxRatePercent>,
  canInferFrom: CanInferFromSummary,
) {
  for (const summary of inferenceSummaries) {
    const indexes = items
      .map((_, index) => index)
      .filter(
        (index) =>
          contexts[index].status === "unresolved" &&
          markerRates.get(index) === summary.taxRatePercent &&
          canInferFrom(summary, index),
      );
    if (indexes.length === 0 || itemTotal(items, indexes) !== summary.taxableAmountYen) continue;
    const context = resolved(summary, "marker_reconciled");
    if (context) indexes.forEach((index) => (contexts[index] = context));
  }
}

/** 単一税率サマリと全明細合計が一致するとき残りを確定する。 */
function resolveSingleSummaryItems(
  items: ExtractedReceiptItem[],
  contexts: TaxContextResolution[],
  inferenceSummaries: ExtractedTaxSummary[],
  canInferFrom: CanInferFromSummary,
) {
  if (inferenceSummaries.length !== 1 || unresolvedIndexes(items, contexts).length === 0) return;
  const indexes = unresolvedIndexes(items, contexts);
  const resolvedIndexes = items
    .map((_, index) => index)
    .filter((index) => contexts[index].status === "resolved");
  const summary = inferenceSummaries[0];
  if (
    indexes.every((index) => canInferFrom(summary, index)) &&
    itemTotal(items, [...resolvedIndexes, ...indexes]) === summary.taxableAmountYen
  ) {
    const context = resolved(summary, "single_summary");
    if (context) indexes.forEach((index) => (contexts[index] = context));
  }
}

function resolvedTotalForRate(
  items: ExtractedReceiptItem[],
  contexts: TaxContextResolution[],
  taxRatePercent: TaxRatePercent,
) {
  return items.reduce((sum, item, index) => {
    const context = contexts[index];
    return context.status === "resolved" && context.taxRatePercent === taxRatePercent
      ? sum + item.printedAmountYen
      : sum;
  }, 0);
}

/** 未解決明細の唯一な部分集合と税サマリを突き合わせて確定する。 */
function resolveSubsetReconciledItems(
  items: ExtractedReceiptItem[],
  contexts: TaxContextResolution[],
  inferenceSummaries: ExtractedTaxSummary[],
  canInferFrom: CanInferFromSummary,
) {
  let madeProgress = true;
  while (madeProgress && unresolvedIndexes(items, contexts).length > 0) {
    madeProgress = false;
    const currentUnresolvedIndexes = unresolvedIndexes(items, contexts);
    const proposals = inferenceSummaries.flatMap((summary) => {
      const alreadyResolved = resolvedTotalForRate(items, contexts, summary.taxRatePercent);
      const indexes = findUniqueSubset(
        items,
        currentUnresolvedIndexes.filter((index) => canInferFrom(summary, index)),
        summary.taxableAmountYen - alreadyResolved,
      );
      return indexes ? [{ summary, indexes }] : [];
    });
    for (const proposal of proposals) {
      const conflicts = proposals.some(
        (other) =>
          other !== proposal && other.indexes.some((index) => proposal.indexes.includes(index)),
      );
      if (conflicts || proposal.indexes.some((index) => contexts[index].status === "resolved")) {
        continue;
      }
      const context = resolved(proposal.summary, "summary_reconciliation");
      if (!context) continue;
      proposal.indexes.forEach((index) => (contexts[index] = context));
      madeProgress = true;
    }
  }
}

/** 残り未解決明細の合計と一意に一致する税サマリへ割り当てる。 */
function resolveRemainingSummaryItems(
  items: ExtractedReceiptItem[],
  contexts: TaxContextResolution[],
  inferenceSummaries: ExtractedTaxSummary[],
  canInferFrom: CanInferFromSummary,
) {
  const currentUnresolvedIndexes = unresolvedIndexes(items, contexts);
  if (currentUnresolvedIndexes.length === 0) return;
  const candidates = inferenceSummaries.filter((summary) => {
    if (!currentUnresolvedIndexes.every((index) => canInferFrom(summary, index))) return false;
    const resolvedTotal = resolvedTotalForRate(items, contexts, summary.taxRatePercent);
    return summary.taxableAmountYen - resolvedTotal === itemTotal(items, currentUnresolvedIndexes);
  });
  if (candidates.length === 1) {
    const context = resolved(candidates[0], "remaining_summary");
    if (context) currentUnresolvedIndexes.forEach((index) => (contexts[index] = context));
  }
}

/** 未解決のまま残った明細へ不足している税情報の理由を付ける。 */
function attachUnresolvedReasons(contexts: TaxContextResolution[]) {
  return contexts.map((context) => {
    if (context.status === "resolved") return context;
    const reasons = [...context.reasons];
    if (context.taxRatePercent === null) reasons.push("unresolved_tax_rate");
    if (context.amountBasis === "unknown") reasons.push("unresolved_amount_basis");
    return { ...context, reasons };
  });
}

/** 明示設定・マーカー・税サマリの突合から明細ごとの税コンテキストを解決する。 */
export function resolveTaxContext(args: ResolveTaxContextArgs): TaxContextResolution[] {
  const contexts = initialTaxContexts(args.items);
  const inferenceSummaries = selectInferenceSummaries(args.taxSummaries);
  const canInferFrom = createCanInferFrom(args.items);

  resolveExplicitAndMatchingItems(args.items, contexts, inferenceSummaries);
  const markerRates = collectMarkerRates(args.evidence);
  resolveMarkerReconciledItems(args.items, contexts, inferenceSummaries, markerRates, canInferFrom);
  resolveSingleSummaryItems(args.items, contexts, inferenceSummaries, canInferFrom);
  resolveSubsetReconciledItems(args.items, contexts, inferenceSummaries, canInferFrom);
  resolveRemainingSummaryItems(args.items, contexts, inferenceSummaries, canInferFrom);

  return attachUnresolvedReasons(contexts);
}
