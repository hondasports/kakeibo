import type {
  ExtractedReceiptItem,
  ExtractedTaxSummary,
  InterpretedReceiptItem,
  TaxContextResolution,
} from "./types";
import { matchTaxSummaryItems } from "./taxAmountBasis";
import { EXPENSE_ENTRY_AMOUNT_MAX } from "../../expenseEntries/expenseEntryItem";

/** 税額・課税対象額・明細金額が按分できる整数範囲か検証する。 */
function canAllocateTaxInput(taxYen: number, taxableAmountYen: number, amounts: number[]) {
  return (
    Number.isInteger(taxYen) &&
    taxYen >= 0 &&
    taxYen <= EXPENSE_ENTRY_AMOUNT_MAX &&
    Number.isInteger(taxableAmountYen) &&
    taxableAmountYen >= 0 &&
    taxableAmountYen <= EXPENSE_ENTRY_AMOUNT_MAX &&
    amounts.every(
      (amount) => Number.isInteger(amount) && Math.abs(amount) <= EXPENSE_ENTRY_AMOUNT_MAX,
    )
  );
}

/** 各明細の税額の整数部と剰余を計算する。 */
function calculateTaxShares(amounts: number[], numerator: bigint, denominator: bigint) {
  return amounts.map((amount, index) => {
    const product = BigInt(amount) * numerator;
    const fraction = ((product % denominator) + denominator) % denominator;
    const base = (product - fraction) / denominator;
    return { index, base, fraction };
  });
}

/** 剰余が大きい明細から順に端数を配る一覧を返す。 */
function orderTaxSharesByFraction(shares: ReturnType<typeof calculateTaxShares>) {
  return shares
    .filter(({ fraction }) => fraction > 0n)
    .sort((a, b) =>
      a.fraction === b.fraction ? a.index - b.index : a.fraction > b.fraction ? -1 : 1,
    );
}

/** 残りの税額を剰余の大きい明細へ1円ずつ配る。 */
function distributeRemainingTax(
  shares: ReturnType<typeof calculateTaxShares>,
  remaining: number,
  order: ReturnType<typeof orderTaxSharesByFraction>,
) {
  if (remaining < 0 || remaining > order.length) return false;
  for (let index = 0; index < remaining; index += 1) order[index].base += 1n;
  return shares.every((share) => Math.abs(Number(share.base)) <= EXPENSE_ENTRY_AMOUNT_MAX);
}

/** 印字税額を明細金額へ按分する。 */
export function allocateTax(
  taxYen: number,
  taxableAmountYen: number,
  amounts: number[],
  exactRate?: { numerator: bigint; denominator: bigint },
): number[] | undefined {
  if (amounts.length === 0) return [];
  if (!canAllocateTaxInput(taxYen, taxableAmountYen, amounts)) return undefined;
  const total = BigInt(taxableAmountYen);
  if (amounts.reduce((sum, amount) => sum + BigInt(amount), 0n) !== total) return undefined;
  if (total === 0n && !exactRate) return taxYen === 0 ? amounts.map(() => 0) : undefined;
  const tax = BigInt(taxYen);
  const numerator = exactRate?.numerator ?? tax;
  const denominator = exactRate?.denominator ?? total;
  if (numerator < 0n || denominator <= 0n) return undefined;
  const shares = calculateTaxShares(amounts, numerator, denominator);
  const remaining = Number(tax - shares.reduce((sum, share) => sum + share.base, 0n));
  const order = orderTaxSharesByFraction(shares);
  if (!distributeRemainingTax(shares, remaining, order)) return undefined;
  return shares.map((share) => Number(share.base));
}

export function findTaxRoundingCombinations(exactTaxes: number[], target: number): number[][] {
  return exactTaxes
    .reduce<number[][]>(
      (combinations, exactTax) =>
        combinations.flatMap((amounts) =>
          [...new Set([Math.floor(exactTax), Math.ceil(exactTax)])].map((tax) => [...amounts, tax]),
        ),
      [[]],
    )
    .filter((amounts) => amounts.reduce((sum, tax) => sum + tax, 0) === target);
}

/** 税コンテキストを反映した明細の初期状態を組み立てる。 */
function buildInitialInterpretedItems(args: {
  items: ExtractedReceiptItem[];
  contexts: TaxContextResolution[];
}): InterpretedReceiptItem[] {
  return args.items.map((item, index) => {
    const context = args.contexts[index];
    const contextWarnings = context.status === "unresolved" ? context.reasons : [];
    return {
      ...item,
      taxRatePercent: context.taxRatePercent,
      amountBasis: context.amountBasis,
      taxContext: context,
      warnings: [...new Set([...item.warnings, ...contextWarnings])],
      allocatedTaxYen: 0,
      taxAllocationStatus:
        context.status === "resolved" && context.taxRatePercent === 0 ? "allocated" : "unallocated",
      normalizedAmountYen: item.printedAmountYen,
    } satisfies InterpretedReceiptItem;
  });
}

/** 税サマリが按分対象として使えるか判定する。 */
function canUseTaxSummary(summary: ExtractedTaxSummary, allocatedRates: Set<number>) {
  if (allocatedRates.has(summary.taxRatePercent)) return false;
  return (
    summary.status === undefined || summary.status === "verified" || summary.status === "coherent"
  );
}

/** 税サマリと同じ税率で確定済みの明細indexを返す。 */
function findResolvedSummaryItemIndexes(
  result: InterpretedReceiptItem[],
  summary: ExtractedTaxSummary,
) {
  const indexes = result
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.taxRatePercent === summary.taxRatePercent)
    .map(({ index }) => index);
  return indexes.every((index) => result[index].taxContext.status === "resolved") ? indexes : [];
}

/** 税サマリに一致する明細の按分結果と登録額を計算する。 */
function calculateSummaryAllocation(
  result: InterpretedReceiptItem[],
  summary: ExtractedTaxSummary,
  indexes: number[],
) {
  const match = matchTaxSummaryItems(
    summary,
    indexes.map((index) => result[index]),
  );
  if (!match) return undefined;
  const allocations = allocateTax(
    summary.taxYen,
    match.printedTotalYen,
    indexes.map((index) => result[index].printedAmountYen),
  );
  if (!allocations) return undefined;
  const normalizedAmounts = indexes.map(
    (itemIndex, allocationIndex) =>
      result[itemIndex].printedAmountYen +
      (match.amountBasis === "tax_excluded" ? allocations[allocationIndex] : 0),
  );
  if (
    normalizedAmounts.some(
      (amount) => !Number.isSafeInteger(amount) || Math.abs(amount) > EXPENSE_ENTRY_AMOUNT_MAX,
    )
  ) {
    return undefined;
  }
  return { allocations, normalizedAmounts };
}

/** 計算済みの按分結果を明細へ反映する。 */
function applySummaryAllocation({
  allocatedRates,
  allocation,
  indexes,
  result,
  summary,
}: {
  allocatedRates: Set<number>;
  allocation: NonNullable<ReturnType<typeof calculateSummaryAllocation>>;
  indexes: number[];
  result: InterpretedReceiptItem[];
  summary: ExtractedTaxSummary;
}) {
  allocatedRates.add(summary.taxRatePercent);
  indexes.forEach((itemIndex, allocationIndex) => {
    result[itemIndex].allocatedTaxYen = allocation.allocations[allocationIndex];
    result[itemIndex].taxAllocationStatus = "allocated";
    result[itemIndex].normalizedAmountYen = allocation.normalizedAmounts[allocationIndex];
  });
}

/** 税サマリ1件を対応する明細へ按分する。 */
function allocateTaxSummaryToItems(
  result: InterpretedReceiptItem[],
  summary: ExtractedTaxSummary,
  allocatedRates: Set<number>,
) {
  if (!canUseTaxSummary(summary, allocatedRates)) return;
  const indexes = findResolvedSummaryItemIndexes(result, summary);
  if (indexes.length === 0) return;
  const allocation = calculateSummaryAllocation(result, summary, indexes);
  if (!allocation) return;
  applySummaryAllocation({ allocatedRates, allocation, indexes, result, summary });
}

/** 税サマリから明細ごとの登録額と税配分を正規化する。 */
export function normalizeAmounts(args: {
  amountYen: number;
  items: ExtractedReceiptItem[];
  contexts: TaxContextResolution[];
  taxSummaries: ExtractedTaxSummary[];
}): InterpretedReceiptItem[] {
  const result = buildInitialInterpretedItems(args);
  const allocatedRates = new Set<number>();
  for (const summary of args.taxSummaries) {
    allocateTaxSummaryToItems(result, summary, allocatedRates);
  }
  return result;
}
