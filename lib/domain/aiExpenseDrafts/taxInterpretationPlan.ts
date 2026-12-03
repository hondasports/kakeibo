import { AI_EXPENSE_DRAFT_NOT_FOUND_MESSAGE } from "./constants";
import {
  type ReceiptTotalSource,
  resolveReceiptTotalSource,
  resolveReceiptTotalSupportingCandidates,
} from "./receiptTotalEvidence";
export {
  type ReceiptTotalSource,
  resolveReceiptTotalSource,
  resolveReceiptTotalSupportingCandidates,
} from "./receiptTotalEvidence";
import { snapshotReceiptDraftValues, resolveReceiptTaxCorrections } from "./receiptDataContract";
/**
 * 税再解釈を下書き・明細へ永続化するための計画を算出する純粋ルール。
 * DB 取得・patch は infra に委ねる。
 */
import type { AiExpenseDraftFields } from "./aiExpenseDraft";
import type { AiExpenseDraftItemFields } from "./aiExpenseDraftItem";
import { classifyAiExpenseDraft } from "./classification";
import { buildDraftReviewState } from "./draftReviewState";
import type { DraftListSummary } from "./reviewTypes";
import type { AiExpenseDraftClassificationStatus, AiExpenseDraftReviewReason } from "./constants";
import { filterNonInterpretationWarnings, nonTaxReviewReasons } from "./reviewReasons";
import { mapDraftItemToTaxFields } from "../receipt/tax/draftTaxMapping";
import {
  reinterpretDraftTax,
  type BulkUnresolvedTaxOverride,
  type DraftTaxOverride,
} from "../receipt/tax/reinterpretDraftTax";

type TaxInterpretationEligibilityError =
  | "not_found"
  | "wrong_group"
  | "missing_amount_or_summaries";

const eligibilityErrorMessages: Record<TaxInterpretationEligibilityError, string> = {
  not_found: AI_EXPENSE_DRAFT_NOT_FOUND_MESSAGE,
  wrong_group: AI_EXPENSE_DRAFT_NOT_FOUND_MESSAGE,
  missing_amount_or_summaries: "Tax reinterpretation requires draft amount and tax summaries",
};

export function getTaxInterpretationEligibilityErrorMessage(
  error: TaxInterpretationEligibilityError,
): string {
  return eligibilityErrorMessages[error];
}

/**
 * 再解釈の適格性を判定する。不在 → 他グループ → 金額欠落の順。
 */
export function validateTaxInterpretationEligibility(
  draft: AiExpenseDraftFields | null,
  groupId: string,
  _overrides?: Pick<TaxInterpretationPlanArgs, "override" | "bulkUnresolvedOverride">,
):
  | { success: true; draft: AiExpenseDraftFields & { amountYen: number } }
  | { success: false; error: TaxInterpretationEligibilityError } {
  if (draft === null) return { success: false, error: "not_found" };
  if (draft.groupId !== groupId) return { success: false, error: "wrong_group" };
  if (draft.amountYen === undefined) {
    return { success: false, error: "missing_amount_or_summaries" };
  }
  return { success: true, draft: { ...draft, amountYen: draft.amountYen } };
}

type TaxInterpretationPlanArgs = {
  preservedNonTaxReasons?: AiExpenseDraftReviewReason[];
  override?: DraftTaxOverride;
  bulkUnresolvedOverride?: BulkUnresolvedTaxOverride;
  receiptTotalSource?: ReceiptTotalSource;
};

type DraftItemTaxPatch = {
  printedAmountYen: number;
  amountYen: number;
  amountBasis?: AiExpenseDraftItemFields["amountBasis"];
  taxRatePercent?: AiExpenseDraftItemFields["taxRatePercent"];
  allocatedTaxYen?: number;
  taxAllocationStatus?: AiExpenseDraftItemFields["taxAllocationStatus"];
  normalizedAmountYen?: number;
  taxResolutionStatus?: AiExpenseDraftItemFields["taxResolutionStatus"];
  taxResolutionSource?: AiExpenseDraftItemFields["taxResolutionSource"];
  taxReviewReasons?: string[];
  taxConfirmedFields?: AiExpenseDraftItemFields["taxConfirmedFields"];
  warnings?: string[];
  updatedAt: number;
};

type DraftTaxInterpretationPatch = {
  status: AiExpenseDraftClassificationStatus;
  receiptInterpretation: AiExpenseDraftFields["receiptInterpretation"];
  taxSummaries: AiExpenseDraftFields["taxSummaries"];
  receiptTotalResolution: AiExpenseDraftFields["receiptTotalResolution"];
  receiptTaxDecision: AiExpenseDraftFields["receiptTaxDecision"];
  warnings: string[];
  reviewReasons: AiExpenseDraftReviewReason[];
  updatedAt: number;
};

type TaxInterpretationPlan = {
  amountAndTaxResolved: boolean;
  listSummary: DraftListSummary;
  itemPatches: Array<{ itemId: string; patch: DraftItemTaxPatch }>;
  draftPatch: DraftTaxInterpretationPatch;
};

/** 現在のdraft・明細・overrideから税再解釈を実行する。 */
function runDraftTaxReinterpretation(
  draft: AiExpenseDraftFields & { amountYen: number },
  items: readonly (AiExpenseDraftItemFields & { id: string })[],
  args: TaxInterpretationPlanArgs,
) {
  return reinterpretDraftTax({
    useCalculatedRegistrationAmounts: true,
    itemLinks: items,
    amountYen: draft.amountYen,
    receiptTotalSource: args.receiptTotalSource ?? resolveReceiptTotalSource(draft),
    receiptTotalConfidence: draft.confidence.amountYen,
    receiptTotalSupportingCandidates: resolveReceiptTotalSupportingCandidates(draft),
    taxSummaries: draft.taxSummaries ?? [],
    sourceTaxSummaries: draft.receiptInterpretation?.values.taxSummaries,
    correctedTaxSummaries: resolveReceiptTaxCorrections(
      draft.receiptUserOverride,
      draft.receiptInterpretation?.values.taxSummaries,
    ),
    markerDefinitions: draft.markerDefinitions,
    rawObservationLines:
      draft.rawObservation?.source === "ai_ocr" ? draft.rawObservation.lines : undefined,
    receiptLineClassifications: draft.receiptInterpretation?.values.receiptLineClassifications,
    items: items.map(mapDraftItemToTaxFields),
    override: args.override,
    bulkUnresolvedOverride: args.bulkUnresolvedOverride,
  });
}

/** totalOnlyの有無を考慮してレビュー分類を計算する。 */
function classifyTaxReinterpretedDraft(
  draft: AiExpenseDraftFields & { amountYen: number },
  items: readonly (AiExpenseDraftItemFields & { id: string })[],
  itemFields: ReturnType<typeof reinterpretDraftTax>["itemFields"],
  interpretationWarnings: string[],
) {
  const ignoresTaxDetails = draft.registrationMode === "totalOnly";
  return classifyAiExpenseDraft({
    documentType: draft.documentType,
    shopName: draft.shopName,
    paymentPlace: draft.paymentPlace,
    payeeName: draft.payeeName,
    paymentPurpose: draft.paymentPurpose,
    date: draft.date,
    amountYen: draft.amountYen,
    categoryId: draft.categoryId,
    confidence: draft.confidence,
    warnings: ignoresTaxDetails
      ? filterNonInterpretationWarnings(draft.warnings ?? [])
      : filterNonInterpretationWarnings(interpretationWarnings),
    multiCategoryConfirmed: true,
    items: ignoresTaxDetails
      ? undefined
      : items.map((item, index) => ({
          itemName: item.itemName,
          amountYen: itemFields[index]?.normalizedAmountYen ?? item.amountYen,
          lineType: item.lineType,
          categoryId: item.categoryId,
        })),
  });
}

/** 再解釈した税フィールドを明細ごとのpatchへ変換する。 */
function buildTaxInterpretationItemPatches(
  items: readonly (AiExpenseDraftItemFields & { id: string })[],
  itemFields: ReturnType<typeof reinterpretDraftTax>["itemFields"],
  now: number,
): TaxInterpretationPlan["itemPatches"] {
  const itemPatches: TaxInterpretationPlan["itemPatches"] = [];
  for (const [index, item] of items.entries()) {
    const fields = itemFields[index];
    if (!fields) {
      continue;
    }
    itemPatches.push({
      itemId: item.id,
      patch: {
        printedAmountYen: item.printedAmountYen ?? fields.printedAmountYen ?? item.amountYen,
        amountYen: fields.normalizedAmountYen ?? item.amountYen,
        amountBasis: fields.amountBasis,
        taxRatePercent: fields.taxRatePercent,
        allocatedTaxYen: fields.allocatedTaxYen,
        taxAllocationStatus: fields.taxAllocationStatus,
        normalizedAmountYen: fields.normalizedAmountYen,
        taxResolutionStatus: fields.taxResolutionStatus,
        taxResolutionSource: fields.taxResolutionSource,
        taxReviewReasons: fields.taxReviewReasons,
        taxConfirmedFields: fields.taxConfirmedFields,
        warnings: fields.warnings,
        updatedAt: now,
      },
    });
  }
  return itemPatches;
}

/** 税再解釈結果からdraftの基本patchを組み立てる。 */
function buildTaxInterpretationDraftPatchBase(
  draft: AiExpenseDraftFields & { amountYen: number },
  items: readonly (AiExpenseDraftItemFields & { id: string })[],
  interpretation: ReturnType<typeof reinterpretDraftTax>["interpretation"],
  now: number,
) {
  const nonInterpretationWarnings = filterNonInterpretationWarnings(draft.warnings ?? []);
  return {
    receiptInterpretation: draft.receiptInterpretation ?? {
      source: "legacy_projection" as const,
      interpretedAt: now,
      values: snapshotReceiptDraftValues(draft, items),
    },
    taxSummaries: items.length === 0 ? draft.taxSummaries : interpretation.taxSummaries,
    receiptTotalResolution: interpretation.receiptTotalResolution,
    receiptTaxDecision: interpretation.decision,
    warnings: [...new Set([...nonInterpretationWarnings, ...interpretation.warnings])],
    updatedAt: now,
  };
}

/**
 * 再解釈を実行し、明細・下書きへ適用する patch を算出する。
 * registrationMode が totalOnly の下書きは税の詳細を無視して分類する。
 */
export function planDraftTaxInterpretation(
  draft: AiExpenseDraftFields & { amountYen: number },
  items: readonly (AiExpenseDraftItemFields & { id: string })[],
  args: TaxInterpretationPlanArgs,
  now: number,
): TaxInterpretationPlan {
  const { interpretation, itemFields } = runDraftTaxReinterpretation(draft, items, args);
  const classification = classifyTaxReinterpretedDraft(
    draft,
    items,
    itemFields,
    interpretation.warnings,
  );
  const itemPatches = buildTaxInterpretationItemPatches(items, itemFields, now);
  const draftPatchBase = buildTaxInterpretationDraftPatchBase(draft, items, interpretation, now);
  const finalItems = items.map((item, index) => ({ ...item, ...itemPatches[index]?.patch }));
  const preservedReasons = args.preservedNonTaxReasons ?? nonTaxReviewReasons(draft.reviewReasons);
  const state = buildDraftReviewState({ ...draft, ...draftPatchBase }, finalItems, {
    reasons: [...classification.reviewReasons, ...preservedReasons],
  });
  return {
    itemPatches,
    amountAndTaxResolved: state.judgment.status === "resolved",
    listSummary: state.listSummary,
    draftPatch: {
      ...draftPatchBase,
      status: state.status,
      reviewReasons: state.reviewReasons,
    },
  };
}
