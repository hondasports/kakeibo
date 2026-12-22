import {
  isDiscountLine,
  isValidSignedLineItemAmount,
  type ReceiptItemLineType,
} from "../receipt/discountItems";
import { hasReceiptTaxMetadata } from "../receipt/tax/draftTaxMapping";
import { buildReviewChecks, type ReviewChecks } from "./reviewChecks";
import { buildAmountCheck } from "./reviewAmountChecks";
import { buildTaxContextFromReviewItem } from "./receiptItemTaxViewModel";
import { mapDraftItemsToReviewItems, mapDraftToReviewForm } from "./reviewDraftMapping";
import { buildReviewTaxEvidence, buildReviewTaxPreview } from "./reviewItemsTaxPreview";
import { validateReviewInput } from "./reviewValidation";
import { takeDraftJudgmentItems, type DraftJudgmentItemScope } from "./judgmentItemWindow";
import type { AiExpenseDraftJudgmentInput, ReviewItemValues } from "./reviewTypes";

type AmountTaxUnresolvedReason = "amount_mismatch" | "user_confirmation_required";

type DraftAmountTaxJudgment = (
  | { status: "not_applicable"; reasons: [] }
  | { status: "resolved"; reasons: [] }
  | {
      status: "unresolved";
      reasons: Array<AmountTaxUnresolvedReason>;
      amountError?: "invalid_item_amount" | "amount_mismatch" | "non_positive_category_total";
      taxRegistrationBlocked?: boolean;
    }
) & { checks: ReviewChecks; unresolvedTaxItemCount: number };

export function analyzeRegistrationAmounts(
  amountYen: number | undefined,
  items: readonly {
    itemName: string;
    lineType?: ReceiptItemLineType;
    amountYen: number;
    normalizedAmountYen?: number;
    categoryId?: string;
  }[],
) {
  const invalidItems = items.map(
    (item) =>
      !isValidSignedLineItemAmount(
        item.itemName,
        item.normalizedAmountYen ?? item.amountYen,
        item.lineType,
      ),
  );
  const totals = new Map<string, number>();
  let total = 0;
  for (const item of items) {
    const amount = item.normalizedAmountYen ?? item.amountYen;
    total += amount;
    if (item.categoryId !== undefined)
      totals.set(item.categoryId, (totals.get(item.categoryId) ?? 0) + amount);
  }
  return {
    invalidItems,
    amountMismatch: amountYen === undefined || total !== amountYen,
    nonPositiveCategoryTotal: [...totals.values()].some((amount) => amount <= 0),
  };
}

function hasUnresolvedDiscountTarget(
  items: ReviewItemValues[],
  originalItems: ReviewItemValues[],
  requiresProductTarget: boolean,
): boolean {
  const products = items.filter((item) => !isDiscountLine(item.itemName, item.lineType));
  const productsById = new Map(products.map((item) => [item.id, item]));
  const productCategories = new Set(products.map((item) => item.categoryId));
  const productRates = new Set(products.map((item) => item.taxRatePercent));
  return items.some((item, index) => {
    if (!isDiscountLine(item.itemName, item.lineType) || Number(item.amountYen) >= 0) return false;
    const targetId = originalItems[index].discountTargetItemId;
    if (targetId === undefined) {
      return (
        requiresProductTarget ||
        !item.categoryId ||
        !productCategories.has(item.categoryId) ||
        (item.taxRatePercent != null && !productRates.has(item.taxRatePercent))
      );
    }
    const target = productsById.get(targetId);
    return (
      !target ||
      item.taxRatePercent !== target.taxRatePercent ||
      (requiresProductTarget && item.categoryId !== target.categoryId)
    );
  });
}

type JudgeDraftAmountAndTaxOptions = {
  itemScope?: DraftJudgmentItemScope;
  inputKind?: "stored" | "form";
};

/** 判定対象の明細範囲を選ぶ。 */
function selectDraftJudgmentItems(
  draft: AiExpenseDraftJudgmentInput,
  options: JudgeDraftAmountAndTaxOptions,
) {
  return options.itemScope === "all_items"
    ? (draft.items ?? [])
    : takeDraftJudgmentItems(draft.items ?? []);
}

/** totalOnlyまたは明細なしdraftの金額税判定を返す。 */
function judgeWithoutDetailedItems(
  draft: AiExpenseDraftJudgmentInput,
  draftItems: NonNullable<AiExpenseDraftJudgmentInput["items"]>,
): DraftAmountTaxJudgment {
  const hasTaxMetadata = hasReceiptTaxMetadata(draft, draftItems);
  const checks = buildReviewChecks({
    items: mapDraftItemsToReviewItems(draftItems),
    paidTotalYen: draft.amountYen,
    taxSummaries: draft.taxSummaries,
    rawObservation: draft.rawObservation,
    receiptLineClassifications: draft.receiptInterpretation?.values.receiptLineClassifications,
    taxModelActive: hasTaxMetadata,
  });
  const unresolvedTaxItemCount = hasTaxMetadata
    ? mapDraftItemsToReviewItems(draftItems).filter(
        (item) => buildTaxContextFromReviewItem(item).status === "unresolved",
      ).length
    : 0;
  if (draft.registrationMode === "totalOnly" || !hasTaxMetadata)
    return { status: "not_applicable", reasons: [], checks, unresolvedTaxItemCount };
  return { status: "unresolved", reasons: ["amount_mismatch"], checks, unresolvedTaxItemCount };
}

/** 判定用のレビュー税プレビューと基礎チェックを組み立てる。 */
function prepareAmountTaxJudgmentPreview(
  draft: AiExpenseDraftJudgmentInput,
  draftItems: NonNullable<AiExpenseDraftJudgmentInput["items"]>,
) {
  const form = mapDraftToReviewForm(draft);
  const originalItems = mapDraftItemsToReviewItems(draftItems);
  const sourceItems = originalItems.map((item, index) => ({
    ...item,
    printedAmountYen: draftItems[index].printedAmountYen ?? draftItems[index].amountYen,
    discountTargetItemId:
      isDiscountLine(item.itemName, item.lineType) && !item.discountTargetItemId
        ? item.id
        : item.discountTargetItemId,
  }));
  const preview = buildReviewTaxPreview(sourceItems, {
    ...buildReviewTaxEvidence(draft),
    paidTotalYen: draft.amountYen,
  });
  const hasTaxMetadata = hasReceiptTaxMetadata(draft, draftItems);
  const checks = buildReviewChecks({
    items: preview.items,
    paidTotalYen: draft.amountYen,
    taxSummaries: preview.taxSummaries,
    rawObservation: draft.rawObservation,
    receiptLineClassifications: draft.receiptInterpretation?.values.receiptLineClassifications,
    taxModelActive: hasTaxMetadata,
  });
  const unresolvedTaxItemCount = hasTaxMetadata
    ? preview.items.filter((item) => buildTaxContextFromReviewItem(item).status === "unresolved")
        .length
    : 0;
  const allocated = preview.items.every((item) => item.taxAllocationStatus === "allocated");
  return {
    form,
    originalItems,
    preview,
    hasTaxMetadata,
    checks,
    unresolvedTaxItemCount,
    allocated,
  };
}

/** 支払合計競合または税配分後の金額突合結果をchecksへ反映する。 */
function applyAmountCheckOverride({
  checks,
  preview,
  hasTaxMetadata,
  allocated,
  paidTotalYen,
}: {
  checks: ReviewChecks;
  preview: ReturnType<typeof buildReviewTaxPreview>;
  hasTaxMetadata: boolean;
  allocated: boolean;
  paidTotalYen: number | undefined;
}) {
  if (preview.receiptTotalConflict) {
    checks.amount = {
      status: "uncomparable",
      variant: "direct",
      blockerCode: "missing-paid-total",
      reason: "支払合計の読み取りが一致していません。レシートの支払額を確認してください",
      focusTarget: "amountYen",
      paidTotalYen,
    };
  } else if (hasTaxMetadata && allocated && checks.amount.status !== "matched") {
    checks.amount = buildAmountCheck({ items: preview.items, paidTotalYen });
  }
}

/** 入力検証と算術検証から金額エラー種別を決める。 */
function resolveAmountError({
  draft,
  draftItems,
  form,
  preview,
  inputKind,
}: {
  draft: AiExpenseDraftJudgmentInput;
  draftItems: NonNullable<AiExpenseDraftJudgmentInput["items"]>;
  form: ReturnType<typeof mapDraftToReviewForm>;
  preview: ReturnType<typeof buildReviewTaxPreview>;
  inputKind: JudgeDraftAmountAndTaxOptions["inputKind"];
}) {
  const validation = validateReviewInput(form, preview.items);
  const arithmetic = analyzeRegistrationAmounts(
    draft.amountYen,
    inputKind === "form"
      ? preview.items.map((item) => ({
          ...item,
          amountYen: Number(item.amountYen),
          categoryId: item.categoryId || undefined,
        }))
      : draftItems,
  );
  return validation.some((issue) => issue.code === "itemName" || issue.code === "itemAmount") ||
    arithmetic.invalidItems.some(Boolean)
    ? ("invalid_item_amount" as const)
    : arithmetic.amountMismatch
      ? ("amount_mismatch" as const)
      : arithmetic.nonPositiveCategoryTotal
        ? ("non_positive_category_total" as const)
        : undefined;
}

/** 保存済み金額が税プレビューの正規化結果とずれているか判定する。 */
function hasStoredTaxMismatch({
  draftItems,
  preview,
  hasTaxMetadata,
  allocated,
  inputKind,
}: {
  draftItems: NonNullable<AiExpenseDraftJudgmentInput["items"]>;
  preview: ReturnType<typeof buildReviewTaxPreview>;
  hasTaxMetadata: boolean;
  allocated: boolean;
  inputKind: JudgeDraftAmountAndTaxOptions["inputKind"];
}) {
  return (
    hasTaxMetadata &&
    allocated &&
    inputKind !== "form" &&
    preview.items.some(
      (item, index) =>
        item.normalizedAmountYen !==
        (draftItems[index].normalizedAmountYen ?? draftItems[index].amountYen),
    )
  );
}

/** 金額・税・割引対象の問題をreview reasonと登録ブロック判定へ変換する。 */
function buildAmountTaxJudgmentResult({
  draft,
  amountError,
  storedTaxMismatch,
  taxProblem,
  preview,
  originalItems,
  checks,
  unresolvedTaxItemCount,
}: {
  draft: AiExpenseDraftJudgmentInput;
  amountError:
    | "invalid_item_amount"
    | "amount_mismatch"
    | "non_positive_category_total"
    | undefined;
  storedTaxMismatch: boolean;
  taxProblem: boolean;
  preview: ReturnType<typeof buildReviewTaxPreview>;
  originalItems: ReviewItemValues[];
  checks: ReviewChecks;
  unresolvedTaxItemCount: number;
}): DraftAmountTaxJudgment {
  const reasons: Array<AmountTaxUnresolvedReason> = [];
  if (
    taxProblem ||
    storedTaxMismatch ||
    (!amountError &&
      hasUnresolvedDiscountTarget(
        preview.items,
        originalItems,
        draft.receiptDataContractVersion !== undefined,
      ))
  ) {
    reasons.push("user_confirmation_required");
  }
  if (amountError) reasons.push("amount_mismatch");
  return reasons.length
    ? {
        status: "unresolved",
        reasons,
        checks,
        unresolvedTaxItemCount,
        ...(amountError ? { amountError } : {}),
        ...(storedTaxMismatch || taxProblem ? { taxRegistrationBlocked: true } : {}),
      }
    : { status: "resolved", reasons: [], checks, unresolvedTaxItemCount };
}

/** 下書きの金額・税状態を登録可否と確認要否へ判定する。 */
export function judgeDraftAmountAndTax(
  draft: AiExpenseDraftJudgmentInput,
  options: JudgeDraftAmountAndTaxOptions = {},
): DraftAmountTaxJudgment {
  const draftItems = selectDraftJudgmentItems(draft, options);
  if (draft.registrationMode === "totalOnly" || draftItems.length === 0) {
    return judgeWithoutDetailedItems(draft, draftItems);
  }

  const prepared = prepareAmountTaxJudgmentPreview(draft, draftItems);
  applyAmountCheckOverride({
    checks: prepared.checks,
    preview: prepared.preview,
    hasTaxMetadata: prepared.hasTaxMetadata,
    allocated: prepared.allocated,
    paidTotalYen: draft.amountYen,
  });
  const amountError = resolveAmountError({
    draft,
    draftItems,
    form: prepared.form,
    preview: prepared.preview,
    inputKind: options.inputKind,
  });
  const storedTaxMismatch = hasStoredTaxMismatch({
    draftItems,
    preview: prepared.preview,
    hasTaxMetadata: prepared.hasTaxMetadata,
    allocated: prepared.allocated,
    inputKind: options.inputKind,
  });
  const taxProblem =
    prepared.hasTaxMetadata &&
    (!prepared.allocated ||
      prepared.unresolvedTaxItemCount > 0 ||
      prepared.preview.receiptTotalConflict);

  return buildAmountTaxJudgmentResult({
    draft,
    amountError,
    storedTaxMismatch,
    taxProblem,
    preview: prepared.preview,
    originalItems: prepared.originalItems,
    checks: prepared.checks,
    unresolvedTaxItemCount: prepared.unresolvedTaxItemCount,
  });
}
