import { isDiscountLine } from "../receipt/discountItems";
import type {
  AiExpenseDraftJudgmentInput,
  ReviewFormValues,
  ReviewItemValues,
} from "./reviewTypes";
import { REVIEW_VALIDATION_MESSAGES, validateReviewInput } from "./reviewValidation";
import {
  buildTaxContextFromReviewItem,
  getReviewItemTaxConfirmation,
} from "./receiptItemTaxViewModel";
import { isVerifiedTaxSummaryStatus } from "../receipt/tax/taxSummaryConsistency";
import { hasReceiptTaxMetadata } from "../receipt/tax/draftTaxMapping";
import { buildTaxRateCheck } from "./reviewTaxChecks";
import { getTaxSummaryConflictLabel } from "./receiptTaxLabels";
import { formatYen } from "../common/currency";

export type ReviewGuidanceItem = {
  id: string;
  message: string;
  target: string;
  required: boolean;
  scope?: "receipt";
  taxSummaryIndex?: number;
};

/** 内部の再解釈の経過で、商品を直しても解消しない・直す先が無い理由。 */
const NON_ACTIONABLE_SUMMARY_REASONS: ReadonlySet<string> = new Set([
  "unresolved_tax_summary",
  "reconciled_to_included",
  "reconciled_to_external",
]);

type ValidationIssue = ReturnType<typeof validateReviewInput>[number];
type TaxRateCheck = ReturnType<typeof buildTaxRateCheck>;

type AddGuidance = (id: string, message: string, target: string, required: boolean) => void;

/** フォーム全体のvalidation issueを操作対象guidanceへ変換する。 */
function formValidationGuidance(validation: ValidationIssue[], add: AddGuidance) {
  for (const issue of validation) {
    const message = REVIEW_VALIDATION_MESSAGES[issue.code].guidance;
    if (issue.itemIndex === undefined && issue.code !== "aggregate" && message)
      add(issue.code, message, issue.field, issue.required);
  }
}

/** 税率別レシートsummaryの照合警告をguidanceへ変換する。 */
function taxSummaryGuidance(
  draft: AiExpenseDraftJudgmentInput | null | undefined,
  taxCheck: TaxRateCheck,
): ReviewGuidanceItem[] {
  const guidance: ReviewGuidanceItem[] = [];
  draft?.taxSummaries?.forEach((summary, index) => {
    const row = taxCheck.rows[index];
    // 内部の再解釈状態や、ユーザーが触れない集計の読み取りは、確認推奨に出さない。
    const reasons = (summary.reasons ?? [])
      .filter((reason) => !NON_ACTIONABLE_SUMMARY_REASONS.has(reason))
      .map(getTaxSummaryConflictLabel);
    const unresolvedDeclaration =
      summary.taxMode === "unknown" || summary.taxableAmountBasis === "unknown";
    if (unresolvedDeclaration) reasons.push("商品の税率・税込／税抜を確認してください");
    if (row?.status === "mismatch")
      reasons.push(
        `商品合計 ${formatYen(row.currentYen ?? 0)} ／ レシートの${summary.taxRatePercent}%対象 ${formatYen(summary.taxableAmountYen)}。商品の税込／税抜・税率を確認してください`,
      );
    if (
      (row?.blockerCode === "basis-conflict" ||
        (isVerifiedTaxSummaryStatus(summary.status) &&
          row?.blockerCode === "unverified-tax-summary")) &&
      row.reason
    ) {
      reasons.push(row.reason);
    }
    const unresolvedStatus =
      summary.status !== undefined && !isVerifiedTaxSummaryStatus(summary.status);
    if (!unresolvedStatus && reasons.length === 0) return;
    guidance.push({
      id: `summary-${index}`,
      message: `${summary.taxRatePercent}%の商品とレシートの照合：${
        [...new Set(reasons)].join(" / ") ||
        "商品の金額・税率・税込／税抜と割引対象を、読み取り原文と照合してください"
      }。`,
      target: "items",
      required: false,
      taxSummaryIndex: index,
    });
  });
  return guidance;
}

function hasSummaryGuidanceForItem(
  item: ReviewItemValues,
  summaryGuidance: ReviewGuidanceItem[],
  draft: AiExpenseDraftJudgmentInput | null | undefined,
) {
  return summaryGuidance.some(
    (issue) =>
      issue.taxSummaryIndex !== undefined &&
      draft?.taxSummaries?.[issue.taxSummaryIndex]?.taxRatePercent === item.taxRatePercent,
  );
}

/** 割引税率と対象商品税率の差をguidanceへ変換する。 */
function discountTaxGuidance(
  item: ReviewItemValues,
  items: ReviewItemValues[],
): ReviewGuidanceItem[] {
  const target = items.find((candidate) => candidate.id === item.discountTargetItemId);
  if (
    !isDiscountLine(item.itemName, item.lineType) ||
    !target ||
    item.taxRatePercent == null ||
    target.taxRatePercent == null ||
    item.taxRatePercent === target.taxRatePercent
  ) {
    return [];
  }
  return [
    {
      id: "discount-tax-" + item.id,
      message:
        "「" +
        (item.itemName || "名称未設定") +
        "」：割引の対象税率が対象商品（" +
        target.taxRatePercent +
        "%）と異なります。レシートを確認して選択してください。",
      target: item.id,
      required: false,
    },
  ];
}

/** 明細ごとのvalidation issueを操作対象guidanceへ変換する。 */
function itemValidationGuidance(
  item: ReviewItemValues,
  itemIndex: number,
  validation: ValidationIssue[],
): ReviewGuidanceItem[] {
  const name = item.itemName || "名称未設定";
  return validation
    .filter((entry) => entry.itemIndex === itemIndex)
    .flatMap((issue): ReviewGuidanceItem[] => {
      if (issue.code === "discountTarget")
        return [
          {
            id: "discount-" + item.id,
            message: "「" + name + "」：割引対象の商品を選択してください。",
            target: item.id,
            required: false,
          },
        ];
      if (issue.code === "itemName")
        return [
          {
            id: "name-" + item.id,
            message: REVIEW_VALIDATION_MESSAGES.itemName.guidance,
            target: item.id,
            required: true,
          },
        ];
      if (issue.code === "itemAmount")
        return [
          {
            id: "amount-" + item.id,
            message: "「" + name + "」：明細金額を確認してください。",
            target: item.id,
            required: true,
          },
        ];
      if (issue.code === "itemCategory")
        return [
          {
            id: "category-" + item.id,
            message: "「" + name + "」：カテゴリを選択してください。",
            target: item.id,
            required: true,
          },
        ];
      return [];
    });
}

/** 税額未確定の明細警告をguidanceへ変換する。 */
function itemAllocationGuidance({
  item,
  allocationAlreadyAdded,
  hasSummaryGuidance,
}: {
  item: ReviewItemValues;
  allocationAlreadyAdded: boolean;
  hasSummaryGuidance: boolean;
}): ReviewGuidanceItem[] {
  if (
    allocationAlreadyAdded ||
    hasSummaryGuidance ||
    item.taxAllocationStatus !== "unallocated" ||
    buildTaxContextFromReviewItem(item).status !== "resolved"
  ) {
    return [];
  }
  return [
    {
      id: "allocation",
      message:
        "「" +
        (item.itemName || "名称未設定") +
        "」：税額は未確定です。商品の金額・税率・税込／税抜と割引対象を、読み取り原文と照合してください。",
      target: "items",
      required: false,
    },
  ];
}

/** 税コンテキスト未解決の明細警告をguidanceへ変換する。 */
function unresolvedTaxGuidance(
  item: ReviewItemValues,
  taxModelActive: boolean,
): ReviewGuidanceItem[] {
  if (!taxModelActive || buildTaxContextFromReviewItem(item).status !== "unresolved") {
    return [];
  }
  return [
    {
      id: `tax-${item.id}`,
      message: `「${item.itemName || "名称未設定"}」：${getReviewItemTaxConfirmation(item).message}`,
      target: item.id,
      required: false,
    },
  ];
}

/** 明細ごとの割引・validation・税確認をguidanceへ変換する。 */
function itemGuidance({
  items,
  validation,
  draft,
  taxModelActive,
  summaryGuidance,
}: {
  items: ReviewItemValues[];
  validation: ValidationIssue[];
  draft: AiExpenseDraftJudgmentInput | null | undefined;
  taxModelActive: boolean;
  summaryGuidance: ReviewGuidanceItem[];
}): ReviewGuidanceItem[] {
  const guidance: ReviewGuidanceItem[] = [];
  for (const [itemIndex, item] of items.entries()) {
    guidance.push(...discountTaxGuidance(item, items));
    guidance.push(
      ...itemAllocationGuidance({
        item,
        allocationAlreadyAdded: guidance.some((issue) => issue.id === "allocation"),
        hasSummaryGuidance: hasSummaryGuidanceForItem(item, summaryGuidance, draft),
      }),
    );
    guidance.push(...itemValidationGuidance(item, itemIndex, validation));
    guidance.push(...unresolvedTaxGuidance(item, taxModelActive));
  }
  return guidance;
}

/** レシート全体の読み取り確認をguidanceへ変換する。 */
function readingGuidance(
  draft: AiExpenseDraftJudgmentInput | null | undefined,
): ReviewGuidanceItem[] {
  if (
    !draft?.reviewReasons.some((reason) =>
      ["low_confidence", "user_confirmation_required", "parse_failed"].includes(reason),
    )
  ) {
    return [];
  }
  return [
    {
      id: "reading",
      message:
        "レシート全体の読み取り確認です。特定の誤りを検出したものではありません。画像と商品名・金額を見比べてください。",
      target: "items",
      required: false,
      scope: "receipt",
    },
  ];
}

export function effectiveReviewMode(form: ReviewFormValues) {
  return form.registrationMode;
}

/** The same list drives required counts, inline messages and the primary action. */
export function getReviewGuidance(
  form: ReviewFormValues,
  items: ReviewItemValues[],
  draft?: AiExpenseDraftJudgmentInput | null,
): ReviewGuidanceItem[] {
  const issues: ReviewGuidanceItem[] = [];
  const add = (id: string, message: string, target: string, required: boolean) =>
    issues.push({ id, message, target, required });
  const validation = validateReviewInput(
    { ...form, registrationMode: effectiveReviewMode(form) },
    items,
  );
  formValidationGuidance(validation, add);

  if (effectiveReviewMode(form) === "detailed") {
    const taxModelActive = draft ? hasReceiptTaxMetadata(draft, items) : true;
    const taxCheck = buildTaxRateCheck({
      items,
      taxSummaries: draft?.taxSummaries,
      rawObservation: draft?.rawObservation,
      receiptLineClassifications: draft?.receiptInterpretation?.values.receiptLineClassifications,
      taxModelActive,
    });
    const summaries = taxSummaryGuidance(draft, taxCheck);
    issues.push(...summaries);
    issues.push(
      ...itemGuidance({ items, validation, draft, taxModelActive, summaryGuidance: summaries }),
    );
    if (validation.some((issue) => issue.code === "aggregate"))
      add("aggregate", REVIEW_VALIDATION_MESSAGES.aggregate.guidance, "items", true);
  }
  issues.push(...readingGuidance(draft));
  return issues;
}
