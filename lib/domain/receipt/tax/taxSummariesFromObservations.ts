import type { ReceiptRawObservationLine } from "../observations";
import type { ExtractedTaxSummary, ResolvedTaxMode, TaxRatePercent } from "./types";

type PrintedTaxMode = ResolvedTaxMode;

type TaxParts = {
  target?: number;
  tax?: number;
  mode?: PrintedTaxMode;
  ambiguous?: boolean;
  includedTarget?: number;
  externalTarget?: number;
  unknownTarget?: number;
};

type PrintedTaxLine = {
  rate: TaxRatePercent;
  isTarget: boolean;
  isTax: boolean;
  mode?: PrintedTaxMode;
};

const RATE_PATTERN = /(?:税率\s*)?(0|8|10)\s*%/;

function parsePrintedTaxLine(rawText: string): PrintedTaxLine | undefined {
  const text = rawText.normalize("NFKC").replace(/\s+/g, "");
  const rateMatch = text.match(RATE_PATTERN);
  if (!rateMatch) return undefined;
  const isTarget = /(?:対象|タイショウ)/.test(text) && !/対象消費税/.test(text);
  return {
    rate: Number(rateMatch[1]) as TaxRatePercent,
    isTarget,
    isTax: /(?:税額|消費税|内税|外税|\(内\)税)/.test(text) && !isTarget,
    mode: /(?:外税|税抜|税別)/.test(text)
      ? "external"
      : /(?:内税|税込|免税|\(内\)税)/.test(text)
        ? "included"
        : undefined,
  };
}

function targetKey(mode: PrintedTaxLine["mode"]): NumericTaxPartKey {
  if (mode === "external") return "externalTarget";
  if (mode === "included") return "includedTarget";
  return "unknownTarget";
}

type NumericTaxPartKey = "target" | "tax" | "includedTarget" | "externalTarget" | "unknownTarget";

function mergePartValue(parts: TaxParts, key: NumericTaxPartKey, amountYen: number) {
  if (parts[key] !== undefined && parts[key] !== amountYen) parts.ambiguous = true;
  parts[key] = amountYen;
}

function mergePrintedTaxLine(parts: TaxParts, line: PrintedTaxLine, amountYen: number) {
  if (line.isTarget) {
    mergePartValue(parts, targetKey(line.mode), amountYen);
    if (line.mode === "external" || parts.mode === undefined) parts.mode = line.mode;
  } else if (line.isTax) {
    mergePartValue(parts, "tax", amountYen);
    if (line.mode === "external" || parts.mode === undefined) parts.mode = line.mode;
  }
  if (line.rate === 0 && line.isTarget) {
    parts.tax = 0;
    parts.mode ??= "included";
  }
}

function collectPrintedTaxParts(lines: ReceiptRawObservationLine[]) {
  const byRate = new Map<TaxRatePercent, TaxParts>();
  for (const line of lines) {
    if (!line.explicitlyPrinted || line.amountYen === null || line.amountYen < 0) continue;
    const parsed = parsePrintedTaxLine(line.rawText);
    if (!parsed) continue;
    const parts = byRate.get(parsed.rate) ?? {};
    mergePrintedTaxLine(parts, parsed, line.amountYen);
    byRate.set(parsed.rate, parts);
  }
  return byRate;
}

function resolveUnknownTarget(
  parts: TaxParts,
  rate: TaxRatePercent,
  receiptTotalYen?: number | null,
) {
  if (parts.unknownTarget === undefined || parts.tax === undefined) return;
  const target = parts.unknownTarget;
  if (parts.mode === "external") {
    const excludedFits = Math.abs(parts.tax - (target * rate) / 100) < 1;
    const includedFits =
      target >= parts.tax && Math.abs(parts.tax - ((target - parts.tax) * rate) / 100) < 1;
    // Unlabelled targets are not necessarily gross. Require a unique arithmetic basis.
    if (excludedFits === includedFits) parts.ambiguous = true;
    else mergePartValue(parts, excludedFits ? "externalTarget" : "includedTarget", target);
  } else if (parts.mode === "included" || target === receiptTotalYen) {
    mergePartValue(parts, "includedTarget", target);
  }
}

function printedSubtotals(lines: ReceiptRawObservationLine[]) {
  return [
    ...new Set(
      lines
        .filter(
          (line) =>
            line.explicitlyPrinted && /小\s*計/.test(line.rawText) && line.amountYen !== null,
        )
        .map((line) => line.amountYen!),
    ),
  ];
}

function inferIncludedMode(parts: TaxParts, rate: TaxRatePercent, receiptTotalYen?: number | null) {
  if (
    parts.mode === undefined &&
    parts.includedTarget === receiptTotalYen &&
    parts.tax !== undefined &&
    parts.includedTarget !== undefined &&
    Math.abs(parts.tax - (parts.includedTarget * rate) / (100 + rate)) < 1
  )
    parts.mode = "included";
}

function inferredExternalSubtotal(
  parts: TaxParts,
  rate: TaxRatePercent,
  subtotals: number[],
  byRateSize: number,
  receiptTotalYen?: number | null,
) {
  if (
    byRateSize !== 1 ||
    subtotals.length !== 1 ||
    parts.tax === undefined ||
    subtotals[0] + parts.tax !== receiptTotalYen ||
    Math.abs(parts.tax - (subtotals[0] * rate) / 100) >= 1
  )
    return undefined;
  return subtotals[0];
}

function resolveExternalTarget(
  parts: TaxParts,
  rate: TaxRatePercent,
  subtotals: number[],
  byRateSize: number,
  receiptTotalYen?: number | null,
) {
  parts.target =
    parts.externalTarget ??
    (parts.includedTarget !== undefined && parts.tax !== undefined
      ? parts.includedTarget - parts.tax
      : inferredExternalSubtotal(parts, rate, subtotals, byRateSize, receiptTotalYen));
  if (
    parts.externalTarget !== undefined &&
    parts.includedTarget !== undefined &&
    parts.externalTarget + (parts.tax ?? 0) !== parts.includedTarget
  )
    parts.ambiguous = true;
}

function resolveTaxParts(
  byRate: Map<TaxRatePercent, TaxParts>,
  lines: ReceiptRawObservationLine[],
  receiptTotalYen?: number | null,
) {
  // A single-rate external receipt can print only subtotal + tax, without a target row.
  const subtotals = printedSubtotals(lines);
  for (const [rate, parts] of byRate) {
    resolveUnknownTarget(parts, rate, receiptTotalYen);
    inferIncludedMode(parts, rate, receiptTotalYen);
    if (parts.mode === "external") {
      resolveExternalTarget(parts, rate, subtotals, byRate.size, receiptTotalYen);
    } else {
      parts.target = parts.includedTarget;
    }
  }
}

function toTaxSummary(taxRatePercent: TaxRatePercent, parts: TaxParts): ExtractedTaxSummary[] {
  if (
    parts.ambiguous ||
    parts.target === undefined ||
    parts.tax === undefined ||
    parts.mode === undefined
  )
    return [];
  const includedAmount = parts.mode === "external" ? parts.target + parts.tax : parts.target;
  return [
    {
      taxRatePercent,
      taxMode: parts.mode,
      taxableAmountYen: parts.target,
      taxableAmountBasis:
        parts.mode === "external" ? ("tax_excluded" as const) : ("tax_included" as const),
      taxYen: parts.tax,
      taxIncludedAmountYen: includedAmount,
      roundingMethod: "unknown" as const,
      confidence: {
        taxRatePercent: 0.8,
        taxMode: 0.8,
        taxableAmountYen: 0.8,
        taxYen: 0.8,
      },
      warnings: ["tax_summary_recovered_from_raw_observations"],
    },
  ];
}

/** 明示印字された税率別行だけから、安全に税サマリを復元する。 */
export function deriveTaxSummariesFromObservations(
  lines: ReceiptRawObservationLine[],
  receiptTotalYen?: number | null,
): ExtractedTaxSummary[] {
  const byRate = collectPrintedTaxParts(lines);
  resolveTaxParts(byRate, lines, receiptTotalYen);
  return [...byRate.entries()].flatMap(([taxRatePercent, parts]) =>
    toTaxSummary(taxRatePercent, parts),
  );
}
