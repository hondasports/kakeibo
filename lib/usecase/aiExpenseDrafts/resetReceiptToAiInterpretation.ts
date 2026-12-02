import { ConvexError } from "convex/values";
import {
  AiExpenseDraft,
  type AiExpenseDraftFields,
} from "../../domain/aiExpenseDrafts/aiExpenseDraft";
import type { AiExpenseDraftItemFields } from "../../domain/aiExpenseDrafts/aiExpenseDraftItem";
import { buildDraftReviewState } from "../../domain/aiExpenseDrafts/draftReviewState";
import { DRAFT_JUDGMENT_ITEM_LIMIT } from "../../domain/aiExpenseDrafts/judgmentItemWindow";
import { getReviewItemReplaceErrorMessage } from "../../domain/aiExpenseDrafts/reviewItemReplace";
import { applyRecordPatch } from "../../domain/common/recordPatch";
import type { UsecaseGroupContext } from "../context";
import { toConvexError } from "../errors";
import type { AiExpenseDraftDeps } from "./deps";
import { loadDraftInGroup } from "./loadDraftInGroup";

type ResettableDraftDeps = Pick<AiExpenseDraftDeps, "drafts" | "draftItems">;
type AiInterpretationValues = NonNullable<AiExpenseDraftFields["receiptInterpretation"]>["values"];

/** リセット可能な下書きをグループ境界つきで読み込む。 */
async function loadResettableDraft(
  ctx: Pick<UsecaseGroupContext, "groupId">,
  deps: ResettableDraftDeps,
  draftId: string,
) {
  const fields = await loadDraftInGroup(deps.drafts, ctx.groupId, draftId);
  const draft = AiExpenseDraft.fromPersisted(fields);
  try {
    draft.assertResettableToAiInterpretation();
  } catch (err) {
    throw toConvexError(err);
  }
  return { fields, values: draft.persisted.receiptInterpretation!.values };
}

/** 現在の明細を削除し、AI解釈スナップショットの明細を挿入する。 */
async function replaceItemsWithAiInterpretation(args: {
  ctx: Pick<UsecaseGroupContext, "groupId">;
  deps: ResettableDraftDeps;
  draftId: string;
  values: AiInterpretationValues;
}): Promise<{ insertedItems: AiExpenseDraftItemFields[]; now: number }> {
  const { ctx, deps, draftId, values } = args;
  const currentItems = await deps.draftItems.listByDraftAsc(
    ctx.groupId,
    draftId,
    DRAFT_JUDGMENT_ITEM_LIMIT + 1,
  );
  if (currentItems.length > DRAFT_JUDGMENT_ITEM_LIMIT) {
    throw new ConvexError(getReviewItemReplaceErrorMessage("existing_items_exceed_window"));
  }
  for (const item of currentItems) {
    await deps.draftItems.delete(item.id!);
  }

  const now = Date.now();
  const insertedItems: AiExpenseDraftItemFields[] = [];
  for (const item of values.items) {
    const { discountTargetItemIndex: _targetIndex, ...itemValues } = item;
    const itemFields: Omit<AiExpenseDraftItemFields, "id" | "creationTime"> = {
      groupId: ctx.groupId,
      draftId,
      ...itemValues,
      createdAt: now,
      updatedAt: now,
    };
    const id = await deps.draftItems.insert(itemFields);
    insertedItems.push({ ...itemFields, id });
  }
  return { insertedItems, now };
}

/** AI解釈スナップショットから下書きへ戻すpatchを組み立てる。 */
function buildAiInterpretationResetPatch(values: AiInterpretationValues, now: number) {
  return {
    status: values.status,
    documentType: values.documentType,
    shopName: values.shopName,
    paymentPlace: values.paymentPlace,
    payeeName: values.payeeName,
    paymentPurpose: values.paymentPurpose,
    date: values.date,
    amountYen: values.amountYen,
    registrationMode: values.registrationMode,
    taxSummaries: values.taxSummaries,
    receiptTotalResolution: values.receiptTotalResolution,
    receiptTaxDecision: values.receiptTaxDecision,
    markerDefinitions: values.markerDefinitions,
    categoryId: values.categoryId,
    confidence: values.confidence,
    warnings: values.warnings,
    reviewReasons: values.reviewReasons,
    receiptUserOverride: undefined,
    updatedAt: now,
  };
}

/** リセット後の状態と一覧サマリを保存し、保存済みの下書き・明細を読み直す。 */
async function persistAiInterpretationReset(args: {
  ctx: Pick<UsecaseGroupContext, "groupId">;
  deps: ResettableDraftDeps;
  draftId: string;
  fields: AiExpenseDraftFields;
  values: AiInterpretationValues;
  insertedItems: AiExpenseDraftItemFields[];
  draftPatch: ReturnType<typeof buildAiInterpretationResetPatch>;
}): Promise<{ draft: AiExpenseDraftFields; items: AiExpenseDraftItemFields[] }> {
  const { ctx, deps, draftId, fields, values, insertedItems, draftPatch } = args;
  // 一覧用の保存サマリはリセット後の下書き・明細（採番済み id 込み）から計算する。
  const patchedFields = applyRecordPatch(
    fields as unknown as Record<string, unknown>,
    draftPatch,
  ) as unknown as AiExpenseDraftFields;
  const { status, reviewReasons, listSummary } = buildDraftReviewState(
    patchedFields,
    insertedItems,
    { reasons: values.reviewReasons, preserveUserConfirmation: true },
  );
  await deps.drafts.patch(draftId, { ...draftPatch, status, reviewReasons, listSummary });
  const updatedDraft = await deps.drafts.findById(draftId);
  if (updatedDraft === null) {
    throw new ConvexError("AI expense draft not found after reset");
  }
  const updatedItems = await deps.draftItems.listByDraftAsc(
    ctx.groupId,
    draftId,
    DRAFT_JUDGMENT_ITEM_LIMIT,
  );
  return { draft: updatedDraft, items: updatedItems };
}

/**
 * 下書きを AI 解釈スナップショットの値へリセットする。
 * 明細をスナップショット内容で置き換え、receiptUserOverride を除去する。
 * 存在しない・他グループ所属はいずれも "not found" として拒否する（既存挙動）。
 */
export async function resetReceiptToAiInterpretation(
  ctx: Pick<UsecaseGroupContext, "groupId">,
  deps: ResettableDraftDeps,
  args: { draftId: string },
): Promise<{ draft: AiExpenseDraftFields; items: AiExpenseDraftItemFields[] }> {
  const { fields, values } = await loadResettableDraft(ctx, deps, args.draftId);
  const { insertedItems, now } = await replaceItemsWithAiInterpretation({
    ctx,
    deps,
    draftId: args.draftId,
    values,
  });
  const draftPatch = buildAiInterpretationResetPatch(values, now);
  return persistAiInterpretationReset({
    ctx,
    deps,
    draftId: args.draftId,
    fields,
    values,
    insertedItems,
    draftPatch,
  });
}
