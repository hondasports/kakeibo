import type { CategoryLike } from "../categories/candidate";
import type {
  AmountBasis,
  ExtractedReceiptItem,
  ExtractedTaxSummary,
  ReceiptMarkerDefinition,
  ReceiptTaxDecision,
  ReceiptTotalResolution,
  ReceiptTaxInput,
  ReceiptTaxInterpretation,
  TaxAllocationStatus,
  TaxRatePercent,
  TaxResolutionSource,
  TaxResolutionStatus,
} from "../receipt/tax/types";
import type { ExtractReceiptFieldsResult } from "../receiptImageExtraction/extractionResult";
import type { ReceiptItemLineType } from "../receipt/discountItems";
import type {
  ReceiptLineClassification,
  ReceiptRawObservationLine,
  ReceiptStructuralLineRole,
} from "../receipt/observations";
import { classifyReceiptLines } from "../receipt/lineClassification";
import {
  prepareReceiptItemEvidence,
  receiptItemMatchName,
  withoutReceiptAmount,
} from "./receiptItemEvidence";
import { buildCategoryCandidates, resolveCategoryIdFromCandidates } from "../categories/candidate";
import { interpretedItemToDraftFields } from "../receipt/tax/draftTaxMapping";
import { interpretReceiptTax } from "../receipt/tax/interpretReceiptTax";
import { interpretReceiptTaxDecision } from "../receipt/tax/interpretReceiptTaxDecision";
import { resolveReceiptTotal } from "../receipt/tax/resolveReceiptTotal";
import { deriveTaxSummariesFromObservations } from "../receipt/tax/taxSummariesFromObservations";
import type {
  AiExpenseDraftConfidence,
  AiExpenseDraftDocumentType,
  AiExpenseDraftReviewReason,
} from "./constants";

type ExtractedItem = NonNullable<ExtractReceiptFieldsResult["items"]>[number];
type ReceiptEvidence = ReturnType<typeof prepareReceiptItemEvidence>;

type DraftItem<TId = string> = {
  itemName: string;
  lineType?: ReceiptItemLineType;
  amountYen: number;
  printedAmountYen?: number;
  amountBasis?: AmountBasis;
  taxRatePercent?: TaxRatePercent | null;
  markers?: string[];
  taxMarker?: string;
  allocatedTaxYen?: number;
  taxAllocationStatus?: TaxAllocationStatus;
  normalizedAmountYen?: number;
  taxResolutionStatus?: TaxResolutionStatus;
  taxResolutionSource?: TaxResolutionSource;
  taxReviewReasons?: string[];
  quantity?: number;
  unitPriceYen?: number;
  categoryName?: string;
  categoryId?: TId;
  confidence: {
    itemName?: number;
    amountYen?: number;
    categoryName?: number;
    categoryId?: number;
  };
  warnings?: string[];
};

type DraftArgs<TId = string> = {
  documentType: AiExpenseDraftDocumentType;
  shopName?: string;
  paymentPlace?: string;
  payeeName?: string;
  paymentPurpose?: string;
  date?: string;
  amountYen?: number;
  taxSummaries?: ExtractedTaxSummary[];
  receiptTotalResolution?: ReceiptTotalResolution;
  receiptTaxDecision?: ReceiptTaxDecision;
  rawObservationLines?: ReceiptRawObservationLine[];
  receiptLineClassifications?: ReceiptLineClassification[];
  markerDefinitions?: ReceiptMarkerDefinition[];
  categoryId?: TId;
  imageFileName?: string;
  confidence: AiExpenseDraftConfidence;
  warnings: string[];
  reviewReasons?: AiExpenseDraftReviewReason[];
  items?: DraftItem<TId>[];
};

const STRUCTURAL_NON_ITEM_ROLES = new Set<ReceiptStructuralLineRole>([
  "tax",
  "subtotal",
  "totalCandidate",
  "paymentMethodAmount",
  "cashReceived",
  "change",
  "unknown",
]);

function receiptTaxAmounts(taxSummaries: ExtractedTaxSummary[]) {
  return [
    ...taxSummaries.flatMap((summary) => [
      summary.taxYen,
      summary.taxableAmountYen,
      ...(summary.taxIncludedAmountYen === undefined ? [] : [summary.taxIncludedAmountYen]),
    ]),
    taxSummaries.reduce((sum, summary) => sum + summary.taxYen, 0),
  ];
}

function classificationForExtractedItem(
  item: ExtractedItem,
  rawLines: ReceiptRawObservationLine[],
  classifications: ReceiptLineClassification[],
  excludedSourceLineIndexes: ReadonlySet<number> = new Set(),
) {
  const itemText = receiptItemMatchName(item.itemName);
  const printedAmountYen = item.printedAmountYen;
  const candidates = classifications.flatMap((classification) => {
    if (excludedSourceLineIndexes.has(classification.sourceLineIndex)) return [];
    const line = rawLines.find(
      (candidate) => candidate.sourceLineIndex === classification.sourceLineIndex,
    );
    if (!line) return [];
    const text = withoutReceiptAmount(line);
    const lineText = receiptItemMatchName(text);
    const textMatches =
      itemText.length > 0 &&
      lineText.length > 0 &&
      (lineText.includes(itemText) || itemText.includes(lineText));
    return textMatches
      ? [
          {
            classification,
            amountMatches: line.amountYen === printedAmountYen,
            exactTextMatch: lineText === itemText,
          },
        ]
      : [];
  });
  const exactCandidates = candidates.filter((candidate) => candidate.exactTextMatch);
  const selectableCandidates = exactCandidates.length > 0 ? exactCandidates : candidates;
  if (exactCandidates.length === 0 && selectableCandidates.length > 1) {
    return { classification: undefined, ambiguousPartialMatch: true };
  }
  return {
    classification: selectableCandidates.sort(
      (left, right) => Number(right.amountMatches) - Number(left.amountMatches),
    )[0]?.classification,
    ambiguousPartialMatch: false,
  };
}

function isNonMonetaryPromotion(item: ExtractedItem): boolean {
  const amount = item.printedAmountYen;
  return (
    amount === 0 &&
    /(?:ポイント.*(?:倍|発行|付与|特典)|会員.*特典)/.test(item.itemName.normalize("NFKC"))
  );
}

function normalizeExtractedItemForTax(item: ExtractedItem): ExtractedReceiptItem {
  return {
    itemName: item.itemName,
    printedAmountYen: item.printedAmountYen,
    taxRatePercent: item.taxRatePercent ?? null,
    amountBasis: item.amountBasis ?? "unknown",
    markers: item.markers ?? [],
    categoryName: item.categoryName,
    quantity: item.quantity,
    unitPriceYen: item.unitPriceYen,
    warnings: item.warnings,
  };
}

/** 入力済みの税内訳を優先し、raw observations から足りない税率だけを補う。 */
function mergeTaxSummaries(
  extractedTaxSummaries: ExtractedTaxSummary[],
  rawObservationLines: ReceiptRawObservationLine[],
  amountYen: number | null,
): ExtractedTaxSummary[] {
  return [
    ...extractedTaxSummaries,
    ...deriveTaxSummariesFromObservations(rawObservationLines, amountYen).filter(
      (summary) =>
        !extractedTaxSummaries.some(
          (existing) => existing.taxRatePercent === summary.taxRatePercent,
        ),
    ),
  ];
}

/** 抽出明細1件だけを対象にしたfallback構造分類を作る。 */
function classifyExtractedItemFallback(
  item: ExtractedItem,
  taxAmountsYen: number[],
): ReceiptLineClassification | undefined {
  const [fallback] = classifyReceiptLines(
    [
      {
        rawText: item.itemName,
        amountText: String(item.printedAmountYen),
        amountYen: item.printedAmountYen,
        lineRoleCandidates: ["item"],
        roleConfidence: item.confidence.itemName ?? 0.5,
        explicitlyPrinted: true,
        sourceLineIndex: 0,
      },
    ],
    { taxAmountsYen },
  );
  return fallback;
}

type ExtractedItemSelectionState = {
  ambiguousExtractedItemIndexes: number[];
  consumedRawLineIndexes: Set<number>;
  matchedRawLineIndexByItem: Map<ExtractedItem, number>;
};

/** 抽出明細が商品行として残るかを判定し、raw行との対応と曖昧さを記録する。 */
function shouldKeepExtractedItem(
  item: ExtractedItem,
  index: number,
  evidenceLines: ReceiptRawObservationLine[],
  receiptLineClassifications: ReceiptLineClassification[],
  taxAmountsYen: number[],
  state: ExtractedItemSelectionState,
): boolean {
  if (isNonMonetaryPromotion(item)) return false;
  const rawMatch = classificationForExtractedItem(
    item,
    evidenceLines,
    receiptLineClassifications,
    state.consumedRawLineIndexes,
  );
  const fromRaw = rawMatch.classification;
  if (rawMatch.ambiguousPartialMatch) state.ambiguousExtractedItemIndexes.push(index);
  const fallback = classifyExtractedItemFallback(item, taxAmountsYen);
  const classification = fromRaw ?? fallback;
  if (fromRaw) state.matchedRawLineIndexByItem.set(item, fromRaw.sourceLineIndex);
  if (fromRaw) {
    state.consumedRawLineIndexes.add(fromRaw.sourceLineIndex);
    const rawAmount = evidenceLines.find(
      (line) => line.sourceLineIndex === fromRaw.sourceLineIndex,
    )?.amountYen;
    if (rawAmount !== undefined && rawAmount !== null && rawAmount !== item.printedAmountYen) {
      state.ambiguousExtractedItemIndexes.push(index);
    }
  }
  if (classification?.status === "ambiguous") {
    state.ambiguousExtractedItemIndexes.push(index);
    return true;
  }
  const role = classification?.candidates[0]?.role ?? "unknown";
  return !STRUCTURAL_NON_ITEM_ROLES.has(role);
}

/** 構造上の非商品行と非金銭行を除いた抽出明細を選ぶ。 */
function selectExtractedItems(
  evidence: ReceiptEvidence,
  receiptLineClassifications: ReceiptLineClassification[],
  taxAmountsYen: number[],
) {
  const state: ExtractedItemSelectionState = {
    ambiguousExtractedItemIndexes: [],
    consumedRawLineIndexes: new Set<number>(),
    matchedRawLineIndexByItem: new Map<ExtractedItem, number>(),
  };
  const extractedItems = evidence.items.filter((item, index) =>
    shouldKeepExtractedItem(
      item,
      index,
      evidence.lines,
      receiptLineClassifications,
      taxAmountsYen,
      state,
    ),
  );
  return { extractedItems, ...state };
}

/** 抽出明細に対応しなかった印字済み商品行を明細として復元する。 */
function recoverRawItems(
  evidenceLines: ReceiptRawObservationLine[],
  receiptLineClassifications: ReceiptLineClassification[],
  consumedRawLineIndexes: ReadonlySet<number>,
): Array<{ item: ExtractedItem; sourceLineIndex: number }> {
  return receiptLineClassifications.flatMap((classification) => {
    if (
      classification.status !== "classified" ||
      consumedRawLineIndexes.has(classification.sourceLineIndex) ||
      !["item", "fee"].includes(classification.candidates[0]?.role ?? "")
    ) {
      return [];
    }
    const line = evidenceLines.find(
      (candidate) => candidate.sourceLineIndex === classification.sourceLineIndex,
    );
    if (!line || !line.explicitlyPrinted || line.amountYen === null || line.amountYen <= 0) {
      return [];
    }
    const itemName = withoutReceiptAmount(line);
    if (!itemName) return [];
    return [
      {
        sourceLineIndex: line.sourceLineIndex,
        item: {
          itemName,
          lineType: "item" as const,
          printedAmountYen: line.amountYen,
          amountBasis: "unknown" as const,
          taxRatePercent: null,
          markers: [],
          categoryName: "",
          confidence: {
            itemName: line.roleConfidence,
            amountYen: line.roleConfidence,
            printedAmountYen: line.roleConfidence,
          },
          warnings: ["item_recovered_from_raw_observation"],
        },
      },
    ];
  });
}

/** 税マーカー説明行から、明細へ適用するマーカー定義を集める。 */
function collectMarkerDefinitions(
  rawObservationLines: ReceiptRawObservationLine[],
  extractedMarkerDefinitions: ReceiptMarkerDefinition[] | undefined,
): ReceiptMarkerDefinition[] {
  const markerDefinitions = [...(extractedMarkerDefinitions ?? [])];
  for (const line of rawObservationLines) {
    const match = line.rawText
      .normalize("NFKC")
      .match(/^\s*([※*◎軽])(?:印)?(?:は|:|：).*?(?:8\s*%|軽減税率)/);
    const marker = match?.[1];
    if (marker && !markerDefinitions.some((definition) => definition.marker === marker)) {
      markerDefinitions.push({ marker, description: line.rawText.normalize("NFKC") });
    }
  }
  return markerDefinitions;
}

/** 明細のraw行に印字された税マーカーを既存マーカーへ重複なく足す。 */
function addPrintedMarkers(
  item: ExtractedItem,
  sourceLineIndex: number,
  evidenceLines: ReceiptRawObservationLine[],
  markerDefinitions: ReceiptMarkerDefinition[],
): ExtractedItem {
  const raw = evidenceLines
    .find((line) => line.sourceLineIndex === sourceLineIndex)
    ?.rawText.normalize("NFKC");
  const printedMarkers = markerDefinitions
    .filter(
      (definition) =>
        raw &&
        (definition.marker === "軽"
          ? /(?:^|\s)軽[※*]?\s*[¥￥]/.test(raw)
          : raw.trimStart().startsWith(definition.marker)),
    )
    .map((definition) => definition.marker);
  return { ...item, markers: [...new Set([...(item.markers ?? []), ...printedMarkers])] };
}

/** 抽出明細と復元明細を印字順へ並べ、印字マーカーを反映する。 */
function buildEffectiveItems(
  extractedItems: ExtractedItem[],
  recoveredRawItems: Array<{ item: ExtractedItem; sourceLineIndex: number }>,
  matchedRawLineIndexByItem: ReadonlyMap<ExtractedItem, number>,
  evidenceLines: ReceiptRawObservationLine[],
  markerDefinitions: ReceiptMarkerDefinition[],
): ExtractedItem[] {
  return [
    ...extractedItems.map((item) => ({
      item,
      sourceLineIndex: matchedRawLineIndexByItem.get(item) ?? Number.MAX_SAFE_INTEGER,
    })),
    ...recoveredRawItems,
  ]
    .sort((left, right) => left.sourceLineIndex - right.sourceLineIndex)
    .map(({ item, sourceLineIndex }) =>
      addPrintedMarkers(item, sourceLineIndex, evidenceLines, markerDefinitions),
    );
}

/** レシート合計が分かるときだけ税解釈の入力を組み立てる。 */
function buildReceiptTaxInput(
  extracted: ExtractReceiptFieldsResult,
  effectiveItems: ExtractedItem[],
  taxSummaries: ExtractedTaxSummary[],
  markerDefinitions: ReceiptMarkerDefinition[],
  rawObservationLines: ReceiptRawObservationLine[],
  receiptLineClassifications: ReceiptLineClassification[],
): ReceiptTaxInput | undefined {
  return extracted.amountYen !== null
    ? {
        amountYen: extracted.amountYen,
        receiptTotalSource: "explicit_label",
        receiptTotalConfidence: extracted.confidence.amountYen,
        items: effectiveItems.map(normalizeExtractedItemForTax),
        taxSummaries,
        markerDefinitions,
        rawObservationLines,
        receiptLineClassifications,
      }
    : undefined;
}

/** 税解釈・税判定・合計解決を1回の税入力から導出する。 */
function resolveTaxArtifacts(
  taxInput: ReceiptTaxInput | undefined,
  extracted: ExtractReceiptFieldsResult,
  taxSummaries: ExtractedTaxSummary[],
): {
  interpretation: ReceiptTaxInterpretation | undefined;
  receiptTaxDecision: ReceiptTaxDecision | undefined;
  receiptTotalResolution: ReceiptTotalResolution;
} {
  const interpretation =
    taxInput && taxInput.items.length > 0 ? interpretReceiptTax(taxInput) : undefined;
  const receiptTaxDecision = taxInput
    ? (interpretation?.decision ?? interpretReceiptTaxDecision(taxInput))
    : undefined;
  const receiptTotalResolution =
    interpretation?.receiptTotalResolution ??
    resolveReceiptTotal({
      amountYen: extracted.amountYen,
      source: "explicit_label",
      confidence: extracted.confidence.amountYen,
      taxSummaries,
    });
  return { interpretation, receiptTaxDecision, receiptTotalResolution };
}

type InterpretedDraftTaxFields = ReturnType<typeof interpretedItemToDraftFields> | undefined;

/** 税解釈の確定状態に応じてdraft明細へ保存する税率を選ぶ。 */
function resolveDraftItemTaxRatePercent(
  item: ExtractedItem,
  taxFields: InterpretedDraftTaxFields,
): TaxRatePercent | null | undefined {
  if (taxFields?.taxResolutionStatus === "unresolved") return null;
  if (taxFields !== undefined) return taxFields.taxRatePercent ?? null;
  return item.taxRatePercent;
}

/** 抽出明細の信頼度をdraft明細の保存形式へ写す。 */
function buildDraftItemConfidence(item: ExtractedItem): DraftItem<never>["confidence"] {
  return {
    itemName: item.confidence.itemName,
    amountYen: item.confidence.amountYen,
    categoryName: item.confidence.categoryName,
    categoryId: item.confidence.categoryName,
  };
}

/** 明細に対応する税解釈結果をdraft保存用の税フィールドへ変換する。 */
function resolveDraftItemTaxFields(
  normalized: ReceiptTaxInterpretation["items"][number] | undefined,
): InterpretedDraftTaxFields {
  return normalized ? interpretedItemToDraftFields(normalized) : undefined;
}

/** 抽出明細のカテゴリ候補から保存先categoryIdを解決する。 */
function resolveDraftItemCategoryId<TId>(
  item: ExtractedItem,
  documentType: AiExpenseDraftDocumentType,
  categories: CategoryLike<TId>[],
): TId | undefined {
  const itemCandidates = buildCategoryCandidates({
    documentType,
    categoryName: item.categoryName,
    shopName: item.itemName,
    categories,
  });
  return resolveCategoryIdFromCandidates(item.categoryName, itemCandidates);
}

/** 税解釈を優先してdraft明細の金額フィールドを解決する。 */
function resolveDraftItemAmountFields(
  item: ExtractedItem,
  normalized: ReceiptTaxInterpretation["items"][number] | undefined,
  taxFields: InterpretedDraftTaxFields,
) {
  return {
    amountYen: normalized?.normalizedAmountYen ?? item.printedAmountYen,
    printedAmountYen: taxFields?.printedAmountYen ?? item.printedAmountYen,
    normalizedAmountYen: taxFields?.normalizedAmountYen,
  };
}

/** 税解釈を優先してdraft明細の税率・配分・判定状態を解決する。 */
function resolveDraftItemTaxStateFields(
  item: ExtractedItem,
  normalized: ReceiptTaxInterpretation["items"][number] | undefined,
  taxFields: InterpretedDraftTaxFields,
) {
  return {
    amountBasis: taxFields?.amountBasis ?? item.amountBasis,
    taxRatePercent: resolveDraftItemTaxRatePercent(item, taxFields),
    markers: normalized?.markers ?? item.markers,
    allocatedTaxYen: taxFields?.allocatedTaxYen,
    taxAllocationStatus: taxFields?.taxAllocationStatus,
    taxResolutionStatus: taxFields?.taxResolutionStatus,
    taxResolutionSource: taxFields?.taxResolutionSource,
    taxReviewReasons: taxFields?.taxReviewReasons,
  };
}

/** 税解釈で補正された数量と単価をdraft明細へ反映する。 */
function resolveDraftItemQuantityFields(
  item: ExtractedItem,
  normalized: ReceiptTaxInterpretation["items"][number] | undefined,
) {
  return {
    quantity: normalized?.quantity ?? item.quantity,
    unitPriceYen: normalized?.unitPriceYen ?? item.unitPriceYen,
  };
}

/** 1件の抽出明細を税解釈とカテゴリ候補を反映したdraft明細へ変換する。 */
function mapEffectiveItemToDraftItem<TId>(
  item: ExtractedItem,
  normalized: ReceiptTaxInterpretation["items"][number] | undefined,
  documentType: AiExpenseDraftDocumentType,
  categories: CategoryLike<TId>[],
): DraftItem<TId> {
  const itemCategoryId = resolveDraftItemCategoryId(item, documentType, categories);
  const taxFields = resolveDraftItemTaxFields(normalized);

  return {
    itemName: item.itemName,
    lineType: item.lineType,
    ...resolveDraftItemAmountFields(item, normalized, taxFields),
    ...resolveDraftItemTaxStateFields(item, normalized, taxFields),
    ...resolveDraftItemQuantityFields(item, normalized),
    categoryName: item.categoryName || undefined,
    categoryId: itemCategoryId,
    confidence: buildDraftItemConfidence(item),
    warnings: taxFields?.warnings ?? item.warnings,
  };
}

/** 全明細を税解釈と同じ順序のままdraft明細へ変換する。 */
function mapEffectiveItemsToDraftItems<TId>(
  effectiveItems: ExtractedItem[],
  interpretation: ReceiptTaxInterpretation | undefined,
  documentType: AiExpenseDraftDocumentType,
  categories: CategoryLike<TId>[],
): DraftItem<TId>[] {
  return effectiveItems.map((item, index) =>
    mapEffectiveItemToDraftItem(item, interpretation?.items[index], documentType, categories),
  );
}

/** 金額を持つ曖昧な構造行だけをレビュー警告の対象として拾う。 */
function findAmbiguousStructuralLines(
  receiptLineClassifications: ReceiptLineClassification[],
  rawObservationLines: ReceiptRawObservationLine[],
): ReceiptLineClassification[] {
  return receiptLineClassifications.filter(
    (classification) =>
      classification.status === "ambiguous" &&
      rawObservationLines.some(
        (line) =>
          line.sourceLineIndex === classification.sourceLineIndex && line.amountYen !== null,
      ),
  );
}

/** ユーザー確認が要る明細・構造行の有無からレビュー理由を作る。 */
function buildReviewReasons(
  ambiguousStructuralLines: ReceiptLineClassification[],
  ambiguousExtractedItemIndexes: number[],
  effectiveItems: ExtractedItem[],
): AiExpenseDraftReviewReason[] | undefined {
  const reviewReasons = [
    ...(ambiguousStructuralLines.length > 0 ||
    ambiguousExtractedItemIndexes.length > 0 ||
    effectiveItems.some(
      (item) =>
        item.printedAmountYen < 0 && (item.lineType === "unknown" || item.lineType === "item"),
    )
      ? (["user_confirmation_required"] as const)
      : []),
  ];
  return reviewReasons.length > 0 ? [...new Set(reviewReasons)] : undefined;
}

/** 抽出・税解釈・曖昧性の警告を発生順に重複なく連結する。 */
function buildDraftWarnings(
  extractedWarnings: string[],
  interpretation: ReceiptTaxInterpretation | undefined,
  ambiguousStructuralLines: ReceiptLineClassification[],
  ambiguousExtractedItemIndexes: number[],
): string[] {
  return [
    ...new Set([
      ...extractedWarnings,
      ...(interpretation?.warnings ?? []),
      ...ambiguousStructuralLines.map(
        (classification) => `ambiguous_receipt_line:${classification.sourceLineIndex}`,
      ),
      ...ambiguousExtractedItemIndexes.map((index) => `ambiguous_extracted_item:${index}`),
    ]),
  ];
}

/** 抽出結果の信頼度をdraft保存形式へ写す。 */
function buildDraftConfidence(extracted: ExtractReceiptFieldsResult): AiExpenseDraftConfidence {
  return {
    documentType: extracted.confidence.documentType,
    shopName: extracted.confidence.shopName,
    paymentPlace: extracted.confidence.paymentPlace,
    payeeName: extracted.confidence.payeeName,
    paymentPurpose: extracted.confidence.paymentPurpose,
    date: extracted.confidence.date,
    amountYen: extracted.confidence.amountYen,
    categoryId: extracted.confidence.categoryName,
  };
}

type DraftAssembly<TId> = {
  extracted: ExtractReceiptFieldsResult;
  taxSummaries: ExtractedTaxSummary[];
  interpretation: ReceiptTaxInterpretation | undefined;
  receiptTotalResolution: ReceiptTotalResolution;
  receiptTaxDecision: ReceiptTaxDecision | undefined;
  receiptLineClassifications: ReceiptLineClassification[];
  markerDefinitions: ReceiptMarkerDefinition[];
  categoryId: TId | undefined;
  imageFileName?: string;
  ambiguousStructuralLines: ReceiptLineClassification[];
  ambiguousExtractedItemIndexes: number[];
  reviewReasons: AiExpenseDraftReviewReason[] | undefined;
  items: DraftItem<TId>[];
};

/** 変換済みの各成果物をdraft作成引数へ組み立てる。 */
function assembleDraftArgs<TId>({
  extracted,
  taxSummaries,
  interpretation,
  receiptTotalResolution,
  receiptTaxDecision,
  receiptLineClassifications,
  markerDefinitions,
  categoryId,
  imageFileName,
  ambiguousStructuralLines,
  ambiguousExtractedItemIndexes,
  reviewReasons,
  items,
}: DraftAssembly<TId>): DraftArgs<TId> {
  return {
    documentType: extracted.documentType,
    shopName: extracted.shopName || undefined,
    paymentPlace: extracted.paymentPlace || undefined,
    payeeName: extracted.payeeName || undefined,
    paymentPurpose: extracted.paymentPurpose || undefined,
    date: extracted.date || undefined,
    amountYen:
      extracted.amountYen !== null && extracted.amountYen > 0 ? extracted.amountYen : undefined,
    taxSummaries: interpretation?.taxSummaries ?? taxSummaries,
    receiptTotalResolution,
    receiptTaxDecision,
    rawObservationLines: extracted.rawObservations,
    receiptLineClassifications,
    markerDefinitions,
    categoryId,
    imageFileName,
    confidence: buildDraftConfidence(extracted),
    warnings: buildDraftWarnings(
      extracted.warnings,
      interpretation,
      ambiguousStructuralLines,
      ambiguousExtractedItemIndexes,
    ),
    reviewReasons,
    items,
  };
}

/** OCR抽出結果から行分類・明細選択・税証拠を準備する。 */
function prepareExtractionMappingEvidence(extracted: ExtractReceiptFieldsResult) {
  const rawObservationLines = extracted.rawObservations ?? [];
  const extractedTaxSummaries = (extracted.taxSummaries ?? []) as ExtractedTaxSummary[];
  const taxSummaries = mergeTaxSummaries(
    extractedTaxSummaries,
    rawObservationLines,
    extracted.amountYen,
  );
  const evidence = prepareReceiptItemEvidence(extracted.items ?? [], rawObservationLines);
  const taxAmountsYen = receiptTaxAmounts(taxSummaries);
  const receiptLineClassifications = classifyReceiptLines(evidence.lines, {
    receiptTotalYen: extracted.amountYen,
    taxAmountsYen,
  });
  const selection = selectExtractedItems(evidence, receiptLineClassifications, taxAmountsYen);
  const recoveredRawItems = recoverRawItems(
    evidence.lines,
    receiptLineClassifications,
    selection.consumedRawLineIndexes,
  );
  const markerDefinitions = collectMarkerDefinitions(
    rawObservationLines,
    extracted.markerDefinitions,
  );
  const effectiveItems = buildEffectiveItems(
    selection.extractedItems,
    recoveredRawItems,
    selection.matchedRawLineIndexByItem,
    evidence.lines,
    markerDefinitions,
  );
  return {
    rawObservationLines,
    taxSummaries,
    receiptLineClassifications,
    selection,
    markerDefinitions,
    effectiveItems,
  };
}

/** レシート全体のカテゴリ候補から保存先categoryIdを解決する。 */
function resolveReceiptCategoryId<TId>(
  extracted: ExtractReceiptFieldsResult,
  categories: CategoryLike<TId>[],
): TId | undefined {
  const candidates = buildCategoryCandidates({
    documentType: extracted.documentType,
    categoryName: extracted.categoryName,
    shopName: extracted.shopName || undefined,
    payeeName: extracted.payeeName || undefined,
    paymentPurpose: extracted.paymentPurpose || undefined,
    categories,
  });
  return resolveCategoryIdFromCandidates(extracted.categoryName, candidates);
}

type ExtractionMappingEvidence = ReturnType<typeof prepareExtractionMappingEvidence>;

/** 準備した証拠から税解釈・draft明細・レビュー理由を導出する。 */
function resolveExtractionMappingArtifacts<TId>(
  extracted: ExtractReceiptFieldsResult,
  categories: CategoryLike<TId>[],
  evidence: ExtractionMappingEvidence,
) {
  const taxInput = buildReceiptTaxInput(
    extracted,
    evidence.effectiveItems,
    evidence.taxSummaries,
    evidence.markerDefinitions,
    evidence.rawObservationLines,
    evidence.receiptLineClassifications,
  );
  const { interpretation, receiptTaxDecision, receiptTotalResolution } = resolveTaxArtifacts(
    taxInput,
    extracted,
    evidence.taxSummaries,
  );
  const items = mapEffectiveItemsToDraftItems(
    evidence.effectiveItems,
    interpretation,
    extracted.documentType,
    categories,
  );
  const ambiguousStructuralLines = findAmbiguousStructuralLines(
    evidence.receiptLineClassifications,
    evidence.rawObservationLines,
  );
  const reviewReasons = buildReviewReasons(
    ambiguousStructuralLines,
    evidence.selection.ambiguousExtractedItemIndexes,
    evidence.effectiveItems,
  );
  return {
    interpretation,
    receiptTaxDecision,
    receiptTotalResolution,
    items,
    ambiguousStructuralLines,
    reviewReasons,
  };
}

/** OCR抽出結果をAI支出draftの作成引数へ変換する。 */
export function mapExtractionToDraftArgs<TId>(
  extracted: ExtractReceiptFieldsResult,
  categories: CategoryLike<TId>[],
  imageFileName?: string,
): DraftArgs<TId> {
  const evidence = prepareExtractionMappingEvidence(extracted);
  const artifacts = resolveExtractionMappingArtifacts(extracted, categories, evidence);

  return assembleDraftArgs({
    extracted,
    taxSummaries: evidence.taxSummaries,
    interpretation: artifacts.interpretation,
    receiptTotalResolution: artifacts.receiptTotalResolution,
    receiptTaxDecision: artifacts.receiptTaxDecision,
    receiptLineClassifications: evidence.receiptLineClassifications,
    markerDefinitions: evidence.markerDefinitions,
    categoryId: resolveReceiptCategoryId(extracted, categories),
    imageFileName,
    ambiguousStructuralLines: artifacts.ambiguousStructuralLines,
    ambiguousExtractedItemIndexes: evidence.selection.ambiguousExtractedItemIndexes,
    reviewReasons: artifacts.reviewReasons,
    items: artifacts.items,
  });
}
