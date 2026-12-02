import { isDiscountLine } from "../discountItems";
import { EXPLICIT_PAYMENT_TOTAL_LABEL, isReceiptTotalLabel } from "../lineClassification";
import type { ReceiptLineClassification, ReceiptRawObservationLine } from "../observations";
import type { ExtractedReceiptItem, ExtractedTaxSummary, TaxRatePercent } from "./types";
import {
  taxSummaryEvidenceLines,
  independentSummaryLines,
  taxSummaryLineKind,
  hasPrintedTaxSummaryEvidence,
  isTaxRateDeclarationLine,
} from "./summaryEvidence";

import { findTaxRoundingCombinations } from "./normalizeAmounts";

const TAX_EVIDENCE_CONFLICT = "contradictory_receipt_tax_evidence";
const TAX_EVIDENCE_MISSING = "unresolved_receipt_tax_evidence";

function isAggregateTaxLine(rawText: string): boolean {
  const text = rawText.normalize("NFKC").replace(/\s+/g, "");
  return (
    !text.includes("%") &&
    (/税額?合計|消費税(?:額)?(?:合計|計)|taxtotal/i.test(text) ||
      /^(?:内|外|\(内\)|\(外\))?(?:消費税(?:額)?(?:等)?|税額(?:等)?|内税(?:額)?|外税(?:額)?)(?:合計|計)?[:：]?[¥￥]?[\d,]+(?:円)?$/.test(
        text,
      ))
  );
}

type DeriveReceiptTaxSummariesArgs = {
  amountYen: number;
  items: ExtractedReceiptItem[];
  lines?: ReceiptRawObservationLine[];
  classifications?: ReceiptLineClassification[];
  correctedSummaries?: ExtractedTaxSummary[];
  allowEstimates?: boolean;
  paidTotalConfirmed?: boolean;
};

type RateBucket = {
  rate: TaxRatePercent;
  group: ExtractedReceiptItem[];
  basis: ExtractedReceiptItem["amountBasis"];
  target: number;
  taxLines: ReceiptRawObservationLine[];
  targetLines: ReceiptRawObservationLine[];
  taxes: number[];
  correctedTaxes: number[];
  correctedTax: number | undefined;
  exactTax: number;
};

type PrintedTotalConflictAnalysis = {
  conflictingTotalLines: ReceiptRawObservationLine[];
  totalConflict: boolean;
};

type ExternalTaxEstimate = {
  resolvedExternal: Map<TaxRatePercent, number>;
  ambiguousEstimatedTax: boolean;
};

/** 税率または価格区分が未解決の明細を含むか判定する。 */
function hasUnresolvedItemTaxInput(items: ExtractedReceiptItem[]): boolean {
  return (
    items.length === 0 ||
    items.some((item) => item.taxRatePercent === null || item.amountBasis === "unknown")
  );
}

/** 未解決入力に対応する空の解析結果を返す。 */
function emptyTaxSummaryAnalysis() {
  return {
    taxSummaries: [],
    printedPaymentTotalConflict: false,
    printedTaxesByRate: new Map<TaxRatePercent, number[]>(),
  };
}

function declaredRatesInText(rawText: string): number[] {
  return [...rawText.normalize("NFKC").matchAll(/(?<![\d.])(\d+(?:\.\d+)?)%/g)].map((match) =>
    Number(match[1]),
  );
}

/** 商品に無い税率だけを示す0円の税証拠行か判定する。 */
function isIrrelevantZeroTaxEvidenceLine(
  line: ReceiptRawObservationLine,
  itemRates: TaxRatePercent[],
): boolean {
  const declaredRates = declaredRatesInText(line.rawText);
  return (
    line.amountYen === 0 &&
    taxSummaryLineKind(line.rawText) !== undefined &&
    declaredRates.length > 0 &&
    declaredRates.every(
      (rate) => [0, 8, 10].includes(rate) && !itemRates.includes(rate as TaxRatePercent),
    )
  );
}

/** 独立した税サマリ証拠行から、解析対象外の0円行を除く。 */
function filterTaxEvidenceLines(
  lines: ReceiptRawObservationLine[] | undefined,
  classifications: ReceiptLineClassification[] | undefined,
  itemRates: TaxRatePercent[],
): ReceiptRawObservationLine[] {
  return independentSummaryLines(lines, classifications).filter(
    (line) => !isIrrelevantZeroTaxEvidenceLine(line, itemRates),
  );
}

/** 税率を明示しない構造行が税・小計候補として残っているか判定する。 */
function isUnlabeledTaxOrSubtotalCandidate(line: ReceiptRawObservationLine): boolean {
  return (
    !isReceiptTotalLabel(line.rawText, line.amountText) &&
    !/subtotal/i.test(line.rawText) &&
    (line.lineRoleCandidates.includes("tax") || line.lineRoleCandidates.includes("subtotal"))
  );
}

/** 税率宣言のない複数税率レシートで、税率を特定できない税サマリ行か判定する。 */
function isRatelessAmbiguousSummaryLine(
  text: string,
  declaredRates: number[],
  taxableRates: TaxRatePercent[],
): boolean {
  return (
    taxableRates.length > 1 &&
    declaredRates.length === 0 &&
    taxSummaryLineKind(text) !== undefined &&
    !/小計|subtotal/i.test(text) &&
    !isAggregateTaxLine(text)
  );
}

/** 1行が税率や金額を特定できない税証拠か判定する。 */
function isUnidentifiedTaxEvidenceLine(
  line: ReceiptRawObservationLine,
  itemRates: TaxRatePercent[],
  taxableRates: TaxRatePercent[],
): boolean {
  if (isTaxRateDeclarationLine(line)) return false;
  if (taxSummaryLineKind(line.rawText) === undefined) {
    return isUnlabeledTaxOrSubtotalCandidate(line);
  }
  const text = line.rawText.normalize("NFKC").replace(/\s+/g, "");
  if (!Number.isSafeInteger(line.amountYen)) return true;
  const declaredRates = declaredRatesInText(text);
  return (
    declaredRates.length !== (text.match(/%/g)?.length ?? 0) ||
    (new Set(declaredRates).size > 1 && taxSummaryLineKind(text) !== "target") ||
    declaredRates.some((rate) => !itemRates.includes(rate as TaxRatePercent)) ||
    isRatelessAmbiguousSummaryLine(text, declaredRates, taxableRates)
  );
}

/** 税証拠行の中に税率・金額を一意に解釈できないものがあるか判定する。 */
function hasUnidentifiedTaxEvidence(
  lines: ReceiptRawObservationLine[],
  itemRates: TaxRatePercent[],
  taxableRates: TaxRatePercent[],
): boolean {
  return lines.some((line) => isUnidentifiedTaxEvidenceLine(line, itemRates, taxableRates));
}

/** ユーザー修正済みの税率別税額だけを一意な候補として取り出す。 */
function correctedTaxesForRate(
  correctedSummaries: ExtractedTaxSummary[],
  rate: TaxRatePercent,
): number[] {
  return [
    ...new Set(
      correctedSummaries
        .filter(
          (summary) =>
            summary.taxRatePercent === rate && summary.userEditedFields?.includes("taxYen"),
        )
        .map((summary) => summary.taxYen),
    ),
  ];
}

/** 税率ごとの明細合計・印字証拠・理論税額を集約する。 */
function buildRateBuckets({
  items,
  lines,
  rates,
  taxableRates,
  classifications,
  correctedSummaries,
}: {
  items: ExtractedReceiptItem[];
  lines: ReceiptRawObservationLine[];
  rates: TaxRatePercent[];
  taxableRates: TaxRatePercent[];
  classifications: ReceiptLineClassification[] | undefined;
  correctedSummaries: ExtractedTaxSummary[];
}): RateBucket[] {
  const options = { singleSummary: rates.length === 1, classifications };
  return rates.map((rate) => {
    const group = items.filter((item) => item.taxRatePercent === rate);
    const basis = group[0].amountBasis;
    const target = group.reduce((sum, item) => sum + item.printedAmountYen, 0);
    const evidenceOptions = {
      ...options,
      singleSummary: rate === 0 ? rates.length === 1 : taxableRates.length === 1,
      ignoreExemptRateForRateLess: rate !== 0 && rates.includes(0),
    };
    const taxLines = taxSummaryEvidenceLines(lines, rate, "tax", evidenceOptions);
    const targetLines = taxSummaryEvidenceLines(lines, rate, "target", evidenceOptions);
    const taxes = [...new Set(taxLines.map((line) => line.amountYen!))];
    const correctedTaxes = correctedTaxesForRate(correctedSummaries, rate);
    const correctedTax = correctedTaxes.length === 1 ? correctedTaxes[0] : undefined;
    const exactTax =
      basis === "tax_included" ? (target * rate) / (100 + rate) : (target * rate) / 100;
    return {
      rate,
      group,
      basis,
      target,
      taxLines,
      targetLines,
      taxes,
      correctedTaxes,
      correctedTax,
      exactTax,
    };
  });
}

/** 税率分類を持たない支払合計行か判定する。 */
function isUnclassifiedTotalLabel(line: ReceiptRawObservationLine): boolean {
  return (
    isReceiptTotalLabel(line.rawText, line.amountText) &&
    taxSummaryLineKind(line.rawText) === undefined
  );
}

/** 「税込合計」のように税額と混同しうる合計ラベルか判定する。 */
function isTaxConfusableTotalLabel(line: ReceiptRawObservationLine): boolean {
  const text = line.rawText.normalize("NFKC").replace(/\s+/g, "");
  return text.includes("税") && !EXPLICIT_PAYMENT_TOTAL_LABEL.test(text);
}

/** 税率別の印字税額と、その合計を求める。 */
function collectPrintedTaxes(buckets: RateBucket[]): {
  printedTaxes: Array<number | undefined>;
  printedTaxTotal: number | undefined;
} {
  const printedTaxes = buckets
    .filter((bucket) => bucket.rate !== 0)
    .map(
      (bucket) => bucket.correctedTax ?? (bucket.taxes.length === 1 ? bucket.taxes[0] : undefined),
    );
  const printedTaxTotal = printedTaxes.every((tax) => tax !== undefined)
    ? printedTaxes.reduce<number>((sum, tax) => sum + (tax ?? 0), 0)
    : undefined;
  return { printedTaxes, printedTaxTotal };
}

/** 支払合計と矛盾する未分類の合計行を抽出する。 */
function analyzePrintedTotalConflicts(
  lines: ReceiptRawObservationLine[],
  amountYen: number,
  buckets: RateBucket[],
): PrintedTotalConflictAnalysis {
  const { printedTaxes, printedTaxTotal } = collectPrintedTaxes(buckets);
  const hasIndependentPaidTotal = lines.some(
    (line) => isUnclassifiedTotalLabel(line) && line.amountYen === amountYen,
  );
  // 「税込合計」のように税額と混同しうる行だけ除外する。「お支払合計」や「税」を含まない「合計」は支払合計そのものなので、税額と同額でも矛盾に残す。
  const conflictingTotalLines = lines.filter(
    (line) =>
      isUnclassifiedTotalLabel(line) &&
      line.amountYen !== amountYen &&
      !(
        hasIndependentPaidTotal &&
        printedTaxes.length > 0 &&
        line.amountYen === printedTaxTotal &&
        isTaxConfusableTotalLabel(line)
      ),
  );
  return { conflictingTotalLines, totalConflict: conflictingTotalLines.length > 0 };
}

/** 印字税額がない外税明細の税額を、支払合計との端数組合せから一意に解決する。 */
function estimateExternalTaxes(
  buckets: RateBucket[],
  amountYen: number,
  items: ExtractedReceiptItem[],
): ExternalTaxEstimate {
  const estimatedExternal = buckets.filter(
    (bucket) =>
      bucket.rate !== 0 &&
      bucket.basis === "tax_excluded" &&
      bucket.correctedTax === undefined &&
      bucket.taxes.length === 0,
  );
  const fixedTax = buckets
    .filter((bucket) => bucket.basis === "tax_excluded" && !estimatedExternal.includes(bucket))
    .reduce((sum, bucket) => sum + (bucket.correctedTax ?? bucket.taxes[0] ?? 0), 0);
  const requiredTax =
    amountYen - items.reduce((sum, item) => sum + item.printedAmountYen, 0) - fixedTax;
  const matches = findTaxRoundingCombinations(
    estimatedExternal.map(({ exactTax }) => exactTax),
    requiredTax,
  );
  return {
    resolvedExternal: new Map<TaxRatePercent, number>(
      matches.length === 1
        ? estimatedExternal.map((bucket, index) => [bucket.rate, matches[0][index]])
        : [],
    ),
    ambiguousEstimatedTax: matches.length > 1,
  };
}

/** 外税レシートで、支払合計・対象額・端数税額が一致するか判定する。 */
function hasReconciledExternalTax({
  bucket,
  taxableRates,
  paidTax,
  lines,
  amountYen,
}: {
  bucket: RateBucket;
  taxableRates: TaxRatePercent[];
  paidTax: number;
  lines: ReceiptRawObservationLine[];
  amountYen: number;
}): boolean {
  return (
    bucket.basis === "tax_excluded" &&
    taxableRates.length === 1 &&
    [Math.floor(bucket.exactTax), Math.ceil(bucket.exactTax)].includes(paidTax) &&
    lines.some(
      (line) =>
        isReceiptTotalLabel(line.rawText, line.amountText) &&
        taxSummaryLineKind(line.rawText) === undefined &&
        line.amountYen === amountYen,
    ) &&
    bucket.targetLines.some((line) => line.amountYen === bucket.target)
  );
}

/** 対象額行の金額が税率バケットの税込・税抜・印字額と矛盾するか判定する。 */
function targetLineConflictsWithBucket({
  line,
  bucket,
  rates,
  excluded,
  included,
}: {
  line: ReceiptRawObservationLine;
  bucket: RateBucket;
  rates: TaxRatePercent[];
  excluded: number;
  included: number;
}): boolean {
  const text = line.rawText.normalize("NFKC").replace(/\s+/g, "");
  if (/税抜|税別/.test(text)) return line.amountYen !== excluded;
  if (/税込/.test(text)) return line.amountYen !== included;
  if (/小計|subtotal/i.test(text) && !text.includes("%")) {
    if (rates.length > 1) return false;
    return (
      line.amountYen !== bucket.target &&
      line.amountYen !== excluded &&
      line.amountYen !== included &&
      !(
        bucket.group.some((item) => item.printedAmountYen < 0) &&
        bucket.group
          .filter((item) => item.printedAmountYen < 0)
          .every((item) => isDiscountLine(item.itemName, item.lineType)) &&
        line.amountYen ===
          bucket.group
            .filter((item) => item.printedAmountYen >= 0)
            .reduce((sum, item) => sum + item.printedAmountYen, 0)
      )
    );
  }
  if (
    bucket.basis === "tax_excluded" &&
    line.amountYen === included &&
    bucket.taxLines.some((taxLine) =>
      /内(?:消費)?税|税込|\(内\)税/.test(taxLine.rawText.normalize("NFKC")),
    )
  )
    return false;
  return line.amountYen !== bucket.target;
}

/** 税率バケット内の金額・証拠・ユーザー修正に矛盾があるか判定する。 */
function rateBucketHasConflict({
  bucket,
  rates,
  tax,
  included,
  excluded,
  unidentifiedEvidence,
  totalConflict,
}: {
  bucket: RateBucket;
  rates: TaxRatePercent[];
  tax: number;
  included: number;
  excluded: number;
  unidentifiedEvidence: boolean;
  totalConflict: boolean;
}): boolean {
  return (
    unidentifiedEvidence ||
    bucket.correctedTaxes.length > 1 ||
    (bucket.rate === 0 &&
      bucket.correctedTax === undefined &&
      bucket.taxes.some((amount) => amount !== 0)) ||
    totalConflict ||
    (bucket.correctedTax === undefined && bucket.taxes.length > 1) ||
    bucket.group.some(
      (item) => item.amountBasis !== bucket.basis || !Number.isSafeInteger(item.printedAmountYen),
    ) ||
    !Number.isSafeInteger(bucket.target) ||
    bucket.target < 0 ||
    ![Math.floor(bucket.exactTax), Math.ceil(bucket.exactTax)].includes(tax) ||
    bucket.taxLines.some((line) => {
      if (bucket.rate === 0) return false;
      const text = line.rawText.normalize("NFKC").replace(/\s+/g, "");
      return bucket.basis === "tax_included" && /外税|税抜|税別/.test(text);
    }) ||
    bucket.targetLines.some((line) =>
      targetLineConflictsWithBucket({ line, bucket, rates, excluded, included }),
    )
  );
}

/** 税率バケットの税額証拠が不足していて推定も確定できないか判定する。 */
function rateBucketMissesEvidence({
  bucket,
  hasPrintedSummaryEvidence,
  allowEstimates,
  paidTotalConfirmed,
  hasReconciledExternalTax,
  resolvedExternal,
  lines,
  amountYen,
}: {
  bucket: RateBucket;
  hasPrintedSummaryEvidence: boolean;
  allowEstimates: boolean | undefined;
  paidTotalConfirmed: boolean | undefined;
  hasReconciledExternalTax: boolean;
  resolvedExternal: Map<TaxRatePercent, number>;
  lines: ReceiptRawObservationLine[];
  amountYen: number;
}): boolean {
  return (
    bucket.rate !== 0 &&
    (hasPrintedSummaryEvidence || !allowEstimates) &&
    bucket.taxes.length === 0 &&
    bucket.correctedTax === undefined &&
    !hasReconciledExternalTax &&
    !(
      allowEstimates &&
      resolvedExternal.has(bucket.rate) &&
      (!hasPrintedSummaryEvidence ||
        paidTotalConfirmed ||
        lines.some(
          (line) =>
            isReceiptTotalLabel(line.rawText, line.amountText) &&
            taxSummaryLineKind(line.rawText) === undefined &&
            line.amountYen === amountYen,
        ))
    )
  );
}

type RateBucketSummaryContext = {
  rates: TaxRatePercent[];
  taxableRates: TaxRatePercent[];
  lines: ReceiptRawObservationLine[];
  amountYen: number;
  items: ExtractedReceiptItem[];
  unidentifiedEvidence: boolean;
  totalConflict: boolean;
  hasPrintedSummaryEvidence: boolean;
  allowEstimates: boolean | undefined;
  paidTotalConfirmed: boolean | undefined;
};

type RateBucketSummaryInput = RateBucketSummaryContext & {
  bucket: RateBucket;
  resolvedExternal: Map<TaxRatePercent, number>;
};

/** 税率バケットの税額と税込・税抜金額を解決する。 */
function resolveRateBucketAmounts(
  bucket: RateBucket,
  resolvedExternal: Map<TaxRatePercent, number>,
): { tax: number; included: number; excluded: number; usedEstimatedTax: boolean } {
  const estimatedTax = resolvedExternal.get(bucket.rate) ?? Math.round(bucket.exactTax);
  const tax =
    bucket.rate === 0
      ? (bucket.correctedTax ?? bucket.taxes[0] ?? 0)
      : (bucket.correctedTax ?? bucket.taxes[0] ?? estimatedTax);
  const usedEstimatedTax =
    bucket.rate !== 0 && bucket.correctedTax === undefined && bucket.taxes.length === 0;
  const included = bucket.target + (bucket.basis === "tax_excluded" ? tax : 0);
  return { tax, included, excluded: included - tax, usedEstimatedTax };
}

/** 税率バケットの証拠状態に対応する警告を返す。 */
function resolveRateBucketWarnings(args: {
  input: RateBucketSummaryInput;
  tax: number;
  included: number;
  excluded: number;
  reconciledExternalTax: boolean;
}): string[] {
  const { input, tax, included, excluded, reconciledExternalTax } = args;
  const conflict = rateBucketHasConflict({
    bucket: input.bucket,
    rates: input.rates,
    tax,
    included,
    excluded,
    unidentifiedEvidence: input.unidentifiedEvidence,
    totalConflict: input.totalConflict,
  });
  if (conflict) return [TAX_EVIDENCE_CONFLICT];
  const missing = rateBucketMissesEvidence({
    bucket: input.bucket,
    hasPrintedSummaryEvidence: input.hasPrintedSummaryEvidence,
    allowEstimates: input.allowEstimates,
    paidTotalConfirmed: input.paidTotalConfirmed,
    hasReconciledExternalTax: reconciledExternalTax,
    resolvedExternal: input.resolvedExternal,
    lines: input.lines,
    amountYen: input.amountYen,
  });
  return missing ? [TAX_EVIDENCE_MISSING] : [];
}

/** 税率バケットを税サマリ形式へ変換し、矛盾・不足警告を付ける。 */
function summarizeRateBucket(input: RateBucketSummaryInput): {
  summary: ExtractedTaxSummary;
  usedEstimatedTax: boolean;
} {
  const { bucket, taxableRates, lines, amountYen, items, resolvedExternal } = input;
  const paidTax = amountYen - items.reduce((sum, item) => sum + item.printedAmountYen, 0);
  const reconciledExternalTax = hasReconciledExternalTax({
    bucket,
    taxableRates,
    paidTax,
    lines,
    amountYen,
  });
  const { tax, included, usedEstimatedTax } = resolveRateBucketAmounts(bucket, resolvedExternal);
  const warnings = resolveRateBucketWarnings({
    input,
    tax,
    included,
    excluded: included - tax,
    reconciledExternalTax,
  });

  return {
    summary: {
      taxRatePercent: bucket.rate,
      taxMode: bucket.basis === "tax_included" ? "included" : "external",
      taxableAmountYen: bucket.target,
      taxableAmountBasis: bucket.basis,
      taxYen: tax,
      taxIncludedAmountYen: included,
      roundingMethod: "unknown",
      ...(bucket.correctedTax === undefined ? {} : { userEditedFields: ["taxYen" as const] }),
      valueOrigin: { source: "items" },
      confidence: {},
      warnings,
    },
    usedEstimatedTax,
  };
}

/** 全税率バケットを税サマリへ変換し、推定税額を使った税率を記録する。 */
function summarizeRateBuckets(
  buckets: RateBucket[],
  context: RateBucketSummaryContext,
  resolvedExternal: Map<TaxRatePercent, number>,
): { summaries: ExtractedTaxSummary[]; estimatedRates: Set<TaxRatePercent> } {
  const estimatedRates = new Set<TaxRatePercent>();
  const summaries = buckets.map((bucket) => {
    const { summary, usedEstimatedTax } = summarizeRateBucket({
      ...context,
      bucket,
      resolvedExternal,
    });
    if (usedEstimatedTax) estimatedRates.add(bucket.rate);
    return summary;
  });
  return { summaries, estimatedRates };
}

/** 全明細・税込合計・税抜合計・正規品合計の照合候補を作る。 */
function buildAggregateAmounts(
  items: ExtractedReceiptItem[],
  summaries: ExtractedTaxSummary[],
): number[] {
  const aggregateAmounts = [
    items.reduce((sum, item) => sum + item.printedAmountYen, 0),
    summaries.reduce((sum, summary) => sum + summary.taxIncludedAmountYen!, 0),
    summaries.reduce((sum, summary) => sum + summary.taxIncludedAmountYen! - summary.taxYen, 0),
  ];
  if (
    items
      .filter((item) => item.printedAmountYen < 0)
      .every((item) => isDiscountLine(item.itemName, item.lineType))
  ) {
    aggregateAmounts.push(
      items
        .filter((item) => item.printedAmountYen >= 0)
        .reduce((sum, item) => sum + item.printedAmountYen, 0),
    );
  }
  return aggregateAmounts;
}

/** 複数税率を併記した対象額行が、対応する税率サマリの合計と矛盾するか判定する。 */
function hasCombinedTargetConflict(
  lines: ReceiptRawObservationLine[],
  summaries: ExtractedTaxSummary[],
): boolean {
  return lines.some((line) => {
    const text = line.rawText.normalize("NFKC").replace(/\s+/g, "");
    const declaredRates = new Set(declaredRatesInText(text));
    if (declaredRates.size < 2 || taxSummaryLineKind(text) !== "target") return false;
    const selected = summaries.filter((summary) => declaredRates.has(summary.taxRatePercent));
    const expected = selected.reduce((sum, summary) => {
      if (/税抜|税別/.test(text)) return sum + summary.taxIncludedAmountYen! - summary.taxYen;
      if (/税込/.test(text)) return sum + summary.taxIncludedAmountYen!;
      return sum + summary.taxableAmountYen;
    }, 0);
    return selected.length !== declaredRates.size || line.amountYen !== expected;
  });
}

/** 税率を持たない小計行が集計候補のどれとも一致しないか判定する。 */
function hasSubtotalConflict(
  lines: ReceiptRawObservationLine[],
  aggregateAmounts: number[],
): boolean {
  return lines.some((line) => {
    const text = line.rawText.normalize("NFKC").replace(/\s+/g, "");
    return (
      /小計|subtotal/i.test(text) &&
      !text.includes("%") &&
      taxSummaryLineKind(text) === "target" &&
      !aggregateAmounts.includes(line.amountYen!)
    );
  });
}

/** 全税率の税額がユーザー修正または免税0円で確定しているか判定する。 */
function aggregateTaxIsCorrected(summaries: ExtractedTaxSummary[]): boolean {
  return (
    summaries.some((summary) => summary.userEditedFields?.includes("taxYen")) &&
    summaries.every(
      (summary) =>
        summary.userEditedFields?.includes("taxYen") ||
        (summary.taxRatePercent === 0 && summary.taxYen === 0),
    )
  );
}

/** レシート全体の税額行が税率別サマリや価格区分と矛盾するか判定する。 */
function hasAggregateTaxConflict(
  lines: ReceiptRawObservationLine[],
  summaries: ExtractedTaxSummary[],
): boolean {
  const corrected = aggregateTaxIsCorrected(summaries);
  return lines.some((line) => {
    if (!isAggregateTaxLine(line.rawText)) return false;
    const text = line.rawText.normalize("NFKC").replace(/\s+/g, "");
    const basisConflict =
      /外(?:消費)?税|\(外\)(?:消費)?税|税抜|税別/.test(text) &&
      summaries.some((summary) => summary.taxRatePercent !== 0 && summary.taxMode === "included");
    return (
      basisConflict ||
      (!corrected && line.amountYen !== summaries.reduce((sum, summary) => sum + summary.taxYen, 0))
    );
  });
}

type AggregateConflictInput = {
  combinedTargetConflict: boolean;
  subtotalConflict: boolean;
  aggregateTaxConflict: boolean;
  ambiguousEstimatedTax: boolean;
  estimatedTotalConflict: boolean;
  estimatedRates: Set<TaxRatePercent>;
};

/** 集計行・推定税額の矛盾を該当する税サマリの警告へ反映する。 */
function applyAggregateTaxWarnings(
  summaries: ExtractedTaxSummary[],
  conflicts: AggregateConflictInput,
): ExtractedTaxSummary[] {
  return summaries.map((summary) =>
    conflicts.combinedTargetConflict ||
    conflicts.subtotalConflict ||
    (conflicts.ambiguousEstimatedTax && conflicts.estimatedRates.has(summary.taxRatePercent)) ||
    conflicts.aggregateTaxConflict ||
    (conflicts.estimatedTotalConflict && conflicts.estimatedRates.has(summary.taxRatePercent))
      ? { ...summary, warnings: [...new Set([...summary.warnings, TAX_EVIDENCE_CONFLICT])] }
      : summary,
  );
}

/** 税率別サマリを導出するための行証拠・バケット・推定税額を準備する。 */
function prepareReceiptTaxSummaryEvidence(args: DeriveReceiptTaxSummariesArgs) {
  const { items } = args;
  const rates = [...new Set(items.map((item) => item.taxRatePercent!))];
  const taxableRates = rates.filter((rate) => rate !== 0);
  const lines = filterTaxEvidenceLines(args.lines, args.classifications, rates);
  const hasPrintedSummaryEvidence = hasPrintedTaxSummaryEvidence(lines, args.classifications);
  const explicitCorrections = args.correctedSummaries ?? [];
  const unidentifiedEvidence = hasUnidentifiedTaxEvidence(lines, rates, taxableRates);
  const buckets = buildRateBuckets({
    items,
    lines,
    rates,
    taxableRates,
    classifications: args.classifications,
    correctedSummaries: explicitCorrections,
  });
  const { conflictingTotalLines, totalConflict } = analyzePrintedTotalConflicts(
    lines,
    args.amountYen,
    buckets,
  );
  const { resolvedExternal, ambiguousEstimatedTax } = estimateExternalTaxes(
    buckets,
    args.amountYen,
    items,
  );
  return {
    rates,
    taxableRates,
    lines,
    hasPrintedSummaryEvidence,
    unidentifiedEvidence,
    buckets,
    conflictingTotalLines,
    totalConflict,
    resolvedExternal,
    ambiguousEstimatedTax,
  };
}

type PreparedReceiptTaxSummaryEvidence = ReturnType<typeof prepareReceiptTaxSummaryEvidence>;

/** 準備した税率バケットから税サマリを導出する。 */
function deriveReceiptTaxSummariesFromEvidence(
  args: DeriveReceiptTaxSummariesArgs,
  evidence: PreparedReceiptTaxSummaryEvidence,
) {
  return summarizeRateBuckets(
    evidence.buckets,
    {
      rates: evidence.rates,
      taxableRates: evidence.taxableRates,
      lines: evidence.lines,
      amountYen: args.amountYen,
      items: args.items,
      unidentifiedEvidence: evidence.unidentifiedEvidence,
      totalConflict: evidence.totalConflict,
      hasPrintedSummaryEvidence: evidence.hasPrintedSummaryEvidence,
      allowEstimates: args.allowEstimates,
      paidTotalConfirmed: args.paidTotalConfirmed,
    },
    evidence.resolvedExternal,
  );
}

/** 集計行と推定税額の矛盾を解析し、該当サマリへ警告を反映する。 */
function applyReceiptTaxAggregateConflicts(args: {
  amountYen: number;
  items: ExtractedReceiptItem[];
  lines: ReceiptRawObservationLine[];
  derived: ExtractedTaxSummary[];
  ambiguousEstimatedTax: boolean;
  estimatedRates: Set<TaxRatePercent>;
}): ExtractedTaxSummary[] {
  const { amountYen, items, lines, derived, ambiguousEstimatedTax, estimatedRates } = args;
  const aggregateAmounts = buildAggregateAmounts(items, derived);
  const combinedTargetConflict = hasCombinedTargetConflict(lines, derived);
  const subtotalConflict = hasSubtotalConflict(lines, aggregateAmounts);
  const aggregateTaxConflict = hasAggregateTaxConflict(lines, derived);
  const estimatedTotalConflict =
    derived.reduce((sum, summary) => sum + summary.taxIncludedAmountYen!, 0) !== amountYen;
  return applyAggregateTaxWarnings(derived, {
    combinedTargetConflict,
    subtotalConflict,
    aggregateTaxConflict,
    ambiguousEstimatedTax,
    estimatedTotalConflict,
    estimatedRates,
  });
}

/** 明細・印字行・支払合計から税率別の税サマリと証拠矛盾を解析する。 */
export function analyzeReceiptTaxSummaries(args: DeriveReceiptTaxSummariesArgs) {
  if (hasUnresolvedItemTaxInput(args.items)) {
    return emptyTaxSummaryAnalysis();
  }

  const evidence = prepareReceiptTaxSummaryEvidence(args);
  const { summaries: derived, estimatedRates } = deriveReceiptTaxSummariesFromEvidence(
    args,
    evidence,
  );
  const taxSummaries = applyReceiptTaxAggregateConflicts({
    amountYen: args.amountYen,
    items: args.items,
    lines: evidence.lines,
    derived,
    ambiguousEstimatedTax: evidence.ambiguousEstimatedTax,
    estimatedRates,
  });

  return {
    taxSummaries,
    printedPaymentTotalConflict: evidence.conflictingTotalLines.some((line) =>
      Number.isSafeInteger(line.amountYen),
    ),
    printedTaxesByRate: new Map(evidence.buckets.map(({ rate, taxes }) => [rate, taxes])),
  };
}

/** 明細・印字行・支払合計から税率別の税サマリだけを導出する。 */
export function deriveReceiptTaxSummaries(
  args: DeriveReceiptTaxSummariesArgs,
): ExtractedTaxSummary[] {
  return analyzeReceiptTaxSummaries(args).taxSummaries;
}
