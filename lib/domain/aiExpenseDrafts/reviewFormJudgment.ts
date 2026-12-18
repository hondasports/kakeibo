import { judgeDraftAmountAndTax } from "./draftAmountTaxJudgment";
import { prepareReviewItemsForSubmit } from "./reviewItemCategories";
import { buildReplacementDraftItemFields } from "./reviewItemReplace";
import type {
  AiExpenseDraftJudgmentInput,
  ReviewFormValues,
  ReviewItemValues,
} from "./reviewTypes";

type SubmittedReviewItem = ReturnType<typeof prepareReviewItemsForSubmit>[number];

/** 保存済み明細をもとにフォーム明細1件を判定用の形状へ変換する。 */
function buildJudgmentItemFromSaved(
  item: SubmittedReviewItem,
  amount: number,
  draftItems: NonNullable<AiExpenseDraftJudgmentInput["items"]>,
) {
  const saved = item.persistedItemId
    ? draftItems.find((entry) => entry._id === item.persistedItemId)
    : undefined;
  const previous = saved && {
    ...saved,
    groupId: "",
    draftId: "",
    confidence: saved.confidence ?? {},
    createdAt: 0,
    updatedAt: 0,
  };
  const replacement = buildReplacementDraftItemFields({
    groupId: "",
    draftId: "",
    now: 0,
    previous,
    item: {
      itemName: item.itemName,
      lineType: item.lineType,
      amountYen: amount,
      categoryId: item.categoryId,
      confirmedTaxRatePercent: item.confirmedTaxRatePercent,
      confirmedAmountBasis: item.confirmedAmountBasis,
    },
  });
  return replacement.success
    ? { ...replacement.fields, _id: item.id, discountTargetItemId: item.discountTargetItemId }
    : {
        ...item,
        _id: item.id,
        amountYen: amount,
        printedAmountYen: undefined,
        normalizedAmountYen: undefined,
      };
}

/** フォーム明細1件を判定用の下書き明細形状へ変換する。 */
function buildJudgmentItem(
  item: SubmittedReviewItem,
  draftItems: AiExpenseDraftJudgmentInput["items"],
) {
  const amount = item.amountYen.trim() === "" ? Number.NaN : Number(item.amountYen);
  if (draftItems === undefined) {
    return {
      ...item,
      _id: item.id,
      amountYen: amount,
      printedAmountYen: Number.isFinite(amount) ? amount : undefined,
      normalizedAmountYen: Number.isFinite(amount) ? item.normalizedAmountYen : undefined,
    };
  }
  return buildJudgmentItemFromSaved(item, amount, draftItems);
}

export function judgeReviewFormAmountAndTax(
  draft: AiExpenseDraftJudgmentInput,
  form: ReviewFormValues,
  items: ReviewItemValues[],
) {
  const submittedItems = prepareReviewItemsForSubmit(items, form.categoryId);
  const amountYen = form.amountYen.trim() === "" ? undefined : Number(form.amountYen);
  return judgeDraftAmountAndTax(
    {
      ...draft,
      documentType: form.documentType,
      shopName: form.shopName,
      date: form.date,
      amountYen,
      categoryId: form.categoryId,
      registrationMode: form.registrationMode,
      items: submittedItems.map((item) => buildJudgmentItem(item, draft.items)),
    },
    { inputKind: "form" },
  );
}
