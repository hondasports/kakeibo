import { DRAFT_JUDGMENT_ITEM_LIMIT } from "../../domain/aiExpenseDrafts/judgmentItemWindow";
import { getReviewItemReplaceErrorMessage } from "../../domain/aiExpenseDrafts/reviewItemReplace";
import { hasReceiptTaxMetadata } from "../../domain/receipt/tax/draftTaxMapping";
import { ConvexError } from "convex/values";
import {
  AiExpenseDraft,
  type AiExpenseDraftFields,
} from "../../domain/aiExpenseDrafts/aiExpenseDraft";
import type {
  AiExpenseDraftItemFields,
  DraftReviewItemInput,
} from "../../domain/aiExpenseDrafts/aiExpenseDraftItem";
import type { AiExpenseDraftDocumentType } from "../../domain/aiExpenseDrafts/constants";
import { classifyAiExpenseDraft } from "../../domain/aiExpenseDrafts/classification";
import { buildDraftReviewState } from "../../domain/aiExpenseDrafts/draftReviewState";
import {
  buildRegistrationPatchFields,
  resolveRegisteredAt,
} from "../../domain/aiExpenseDrafts/registration";
import {
  buildDraftRegistrationItems,
  resolveRegistrationMode,
} from "../../domain/aiExpenseDrafts/registrationItems";
import {
  snapshotReceiptDraftValues,
  type AiExpenseRegistrationMode,
} from "../../domain/aiExpenseDrafts/receiptDataContract";
import {
  buildReviewConfidence,
  getReviewUpdateReadyErrorMessage,
  resolveReviewRegistrationMode,
  validateReviewUpdateCanBecomeReady,
} from "../../domain/aiExpenseDrafts/review";
import { nonTaxReviewReasons } from "../../domain/aiExpenseDrafts/reviewReasons";
import { validatePositiveCategoryTotals } from "../../domain/aiExpenseDrafts/reviewItems";
import { applyRecordPatch } from "../../domain/common/recordPatch";
import { trimOptional } from "../../domain/common/string";
import { resolveReceiptTotal } from "../../domain/receipt/tax/resolveReceiptTotal";
import type { UsecaseGroupContext } from "../context";
import { toConvexError } from "../errors";
import type { AiExpenseDraftDeps } from "./deps";
import { assertActiveCategoryForDraft } from "./assertActiveCategoryForDraft";
import { loadDraftInGroup } from "./loadDraftInGroup";

const REVIEW_OVERRIDE_FIELDS = [
  "documentType",
  "shopName",
  "paymentPlace",
  "payeeName",
  "paymentPurpose",
  "date",
  "amountYen",
  "registrationMode",
  "categoryId",
] as const;

type UpdateForReviewUsecaseArgs = {
  draftId: string;
  documentType: AiExpenseDraftDocumentType;
  shopName?: string;
  paymentPlace?: string;
  payeeName?: string;
  paymentPurpose?: string;
  date: string;
  amountYen: number;
  registrationMode?: AiExpenseRegistrationMode;
  categoryId: string;
  items?: DraftReviewItemInput[];
};

type UpdateForReviewDeps = Pick<
  AiExpenseDraftDeps,
  | "drafts"
  | "draftItems"
  | "categories"
  | "taxInterpretation"
  | "overrideSnapshots"
  | "itemReplace"
  | "expenseEntryReconcile"
>;

/** 下書き・カテゴリ・review ready条件を検証する。 */
async function validateReviewUpdateRequest(
  ctx: UsecaseGroupContext,
  deps: UpdateForReviewDeps,
  args: UpdateForReviewUsecaseArgs,
) {
  const fields = await loadDraftInGroup(deps.drafts, ctx.groupId, args.draftId);
  const draft = AiExpenseDraft.fromPersisted(fields);
  const wasRegistered = draft.isRegistered();
  const registrationMode = resolveReviewRegistrationMode(args, fields);
  try {
    draft.assertReviewableFromQueue();
  } catch (err) {
    throw toConvexError(err);
  }

  await assertActiveCategoryForDraft(deps.categories, args.categoryId, ctx.groupId);
  const readyCheck = validateReviewUpdateCanBecomeReady(args);
  if (!readyCheck.success) {
    throw new ConvexError(getReviewUpdateReadyErrorMessage(readyCheck.error, args.documentType));
  }
  return { fields, wasRegistered, registrationMode };
}

/** legacy税スナップショットを補い、明細置換後のdraft/itemsを返す。 */
async function prepareReviewUpdateItems({
  ctx,
  deps,
  args,
  fields,
  registrationMode,
  now,
}: {
  ctx: UsecaseGroupContext;
  deps: UpdateForReviewDeps;
  args: UpdateForReviewUsecaseArgs;
  fields: AiExpenseDraftFields;
  registrationMode: AiExpenseRegistrationMode;
  now: number;
}) {
  const originalItems = await deps.draftItems.listByDraftAsc(
    ctx.groupId,
    args.draftId,
    DRAFT_JUDGMENT_ITEM_LIMIT + 1,
  );
  if (originalItems.length > DRAFT_JUDGMENT_ITEM_LIMIT) {
    throw new ConvexError(getReviewItemReplaceErrorMessage("existing_items_exceed_window"));
  }
  const shouldReinterpretTax = hasReceiptTaxMetadata(fields, originalItems);
  // 読み込み済みの下書き・明細を引き回し、patch 内容をメモリ上で追跡して再読み込みを省く。
  let currentDraft: AiExpenseDraftFields = fields;
  if (!fields.receiptInterpretation && shouldReinterpretTax) {
    const legacyInterpretationPatch = {
      receiptInterpretation: {
        source: "legacy_projection" as const,
        interpretedAt: now,
        values: snapshotReceiptDraftValues(fields, originalItems),
      },
    };
    await deps.drafts.patch(args.draftId, legacyInterpretationPatch);
    currentDraft = applyRecordPatch(
      currentDraft as unknown as Record<string, unknown>,
      legacyInterpretationPatch,
    ) as unknown as AiExpenseDraftFields;
  }
  let currentItems = originalItems;
  if (args.items !== undefined) {
    if (registrationMode === "detailed" && !validatePositiveCategoryTotals(args.items)) {
      throw new ConvexError("Draft category total must be greater than zero");
    }
    currentItems = await deps.itemReplace.replaceForReview(
      args.draftId,
      ctx.groupId,
      args.items,
      now,
      originalItems,
    );
  }
  return { currentDraft, currentItems, shouldReinterpretTax };
}

/** レビュー入力からconfidenceとreview分類を組み立てる。 */
function buildReviewClassification({
  args,
  fields,
  registrationMode,
}: {
  args: UpdateForReviewUsecaseArgs;
  fields: AiExpenseDraftFields;
  registrationMode: AiExpenseRegistrationMode;
}) {
  const reviewConfidence = buildReviewConfidence(fields.confidence, {
    shopName: args.shopName,
    paymentPlace: args.paymentPlace,
    payeeName: args.payeeName,
    paymentPurpose: args.paymentPurpose,
  });

  const classification = classifyAiExpenseDraft({
    documentType: args.documentType,
    shopName: trimOptional(args.shopName),
    paymentPlace: trimOptional(args.paymentPlace),
    payeeName: trimOptional(args.payeeName) ?? trimOptional(args.shopName),
    paymentPurpose: trimOptional(args.paymentPurpose) ?? trimOptional(args.shopName),
    date: trimOptional(args.date),
    amountYen: args.amountYen,
    categoryId: args.categoryId,
    confidence: reviewConfidence,
    warnings: [],
    multiCategoryConfirmed: true,
    items:
      registrationMode === "detailed"
        ? args.items?.map((item) => ({
            itemName: item.itemName,
            amountYen: item.amountYen,
            lineType: item.lineType,
            categoryId: item.categoryId,
          }))
        : undefined,
  });
  return { reviewConfidence, classification };
}

/** レビュー入力値をdraftへpatchし、メモリ上のdraftへも反映する。 */
async function patchReviewFields({
  deps,
  args,
  currentDraft,
  registrationMode,
  reviewConfidence,
  now,
}: {
  deps: UpdateForReviewDeps;
  args: UpdateForReviewUsecaseArgs;
  currentDraft: AiExpenseDraftFields;
  registrationMode: AiExpenseRegistrationMode;
  reviewConfidence: ReturnType<typeof buildReviewConfidence>;
  now: number;
}) {
  const reviewFieldsPatch = {
    documentType: args.documentType,
    shopName: trimOptional(args.shopName),
    paymentPlace: trimOptional(args.paymentPlace),
    payeeName: trimOptional(args.payeeName),
    paymentPurpose: trimOptional(args.paymentPurpose),
    date: trimOptional(args.date),
    amountYen: args.amountYen,
    registrationMode,
    categoryId: args.categoryId,
    confidence: reviewConfidence,
    updatedAt: now,
  };
  await deps.drafts.patch(args.draftId, reviewFieldsPatch);
  return applyRecordPatch(
    currentDraft as unknown as Record<string, unknown>,
    reviewFieldsPatch,
  ) as unknown as AiExpenseDraftFields;
}

/** registered済みdraftを支出エントリへリコンサイルする。 */
async function reconcileRegisteredDraftForReview({
  ctx,
  deps,
  args,
  wasRegistered,
  updatedDraft,
  updatedItems,
  now,
}: {
  ctx: UsecaseGroupContext;
  deps: UpdateForReviewDeps;
  args: UpdateForReviewUsecaseArgs;
  wasRegistered: boolean;
  updatedDraft: AiExpenseDraftFields;
  updatedItems: AiExpenseDraftItemFields[];
  now: number;
}): Promise<AiExpenseDraftFields> {
  if (!wasRegistered) {
    return updatedDraft;
  }
  let registrationItems;
  try {
    registrationItems = buildDraftRegistrationItems(updatedDraft, updatedItems);
  } catch (err) {
    throw toConvexError(err);
  }
  await deps.expenseEntryReconcile.reconcile({
    draft: updatedDraft,
    groupId: ctx.groupId,
    userId: ctx.userId,
    items: registrationItems,
    now,
  });
  const reconcilePatch = {
    status: "registered" as const,
    ...buildRegistrationPatchFields({
      destination: "expense_entries" as const,
      registrationMode: resolveRegistrationMode(updatedDraft),
      amountYen: updatedDraft.amountYen!,
      date: updatedDraft.date!,
      categoryIds: [...new Set(registrationItems.map((item) => item.categoryId))],
      registeredAt: resolveRegisteredAt(updatedDraft, now),
    }),
    updatedAt: now,
  };
  await deps.drafts.patch(args.draftId, reconcilePatch);
  return applyRecordPatch(
    updatedDraft as unknown as Record<string, unknown>,
    reconcilePatch,
  ) as unknown as AiExpenseDraftFields;
}

/** 税解釈を再計算して永続化し、必要なら登録済み支出へ反映する。 */
async function persistTaxReinterpretedReview({
  ctx,
  deps,
  args,
  currentDraft,
  currentItems,
  classification,
  wasRegistered,
  now,
}: {
  ctx: UsecaseGroupContext;
  deps: UpdateForReviewDeps;
  args: UpdateForReviewUsecaseArgs;
  currentDraft: AiExpenseDraftFields;
  currentItems: AiExpenseDraftItemFields[];
  classification: ReturnType<typeof classifyAiExpenseDraft>;
  wasRegistered: boolean;
  now: number;
}) {
  const reinterpreted = await deps.taxInterpretation.persistInterpretation({
    draftId: args.draftId,
    groupId: ctx.groupId,
    draft: currentDraft,
    items: currentItems,
    receiptTotalSource: "user_confirmed",
    preservedNonTaxReasons: nonTaxReviewReasons(classification.reviewReasons),
  });
  const updated = await deps.overrideSnapshots.persist({
    draftId: args.draftId,
    groupId: ctx.groupId,
    fields: [
      ...REVIEW_OVERRIDE_FIELDS,
      "receiptTotalResolution",
      ...(args.items === undefined ? [] : ["items"]),
    ],
    updatedAt: now,
    draft: reinterpreted.draft,
    items: reinterpreted.items,
  });
  return reconcileRegisteredDraftForReview({
    ctx,
    deps,
    args,
    wasRegistered,
    updatedDraft: updated,
    updatedItems: reinterpreted.items,
    now,
  });
}

/** 税再解釈のないレビュー状態を永続化し、必要なら登録済み支出へ反映する。 */
async function persistDirectReview({
  ctx,
  deps,
  args,
  fields,
  currentDraft,
  currentItems,
  classification,
  reviewConfidence,
  wasRegistered,
  now,
}: {
  ctx: UsecaseGroupContext;
  deps: UpdateForReviewDeps;
  args: UpdateForReviewUsecaseArgs;
  fields: AiExpenseDraftFields;
  currentDraft: AiExpenseDraftFields;
  currentItems: AiExpenseDraftItemFields[];
  classification: ReturnType<typeof classifyAiExpenseDraft>;
  reviewConfidence: ReturnType<typeof buildReviewConfidence>;
  wasRegistered: boolean;
  now: number;
}) {
  const receiptTotalResolution = resolveReceiptTotal({
    amountYen: args.amountYen,
    source: "user_confirmed",
    confidence: reviewConfidence.amountYen,
    supportingCandidates: fields.receiptTotalResolution?.candidates.filter(
      (candidate) => candidate.source !== "user_confirmed",
    ),
    taxSummaries: [],
  });
  const { status, reviewReasons, listSummary } = buildDraftReviewState(
    { ...currentDraft, receiptTotalResolution },
    currentItems,
    { reasons: classification.reviewReasons },
  );
  const statusPatch = {
    status,
    reviewReasons,
    listSummary,
    receiptTotalResolution,
    updatedAt: now,
  };
  await deps.drafts.patch(args.draftId, statusPatch);
  const patchedDraft = applyRecordPatch(
    currentDraft as unknown as Record<string, unknown>,
    statusPatch,
  ) as unknown as AiExpenseDraftFields;

  const updated = await deps.overrideSnapshots.persist({
    draftId: args.draftId,
    groupId: ctx.groupId,
    fields: [
      ...REVIEW_OVERRIDE_FIELDS,
      "receiptTotalResolution",
      ...(args.items === undefined ? [] : ["items"]),
    ],
    updatedAt: now,
    draft: patchedDraft,
    items: currentItems,
  });
  return reconcileRegisteredDraftForReview({
    ctx,
    deps,
    args,
    wasRegistered,
    updatedDraft: updated,
    updatedItems: currentItems,
    now,
  });
}

/**
 * AI 下書きのレビュー内容を保存する。
 * 税解釈がある場合は再計算を永続化し、registered 済みなら支出エントリへリコンサイルする。
 */
export async function updateAiExpenseDraftForReview(
  ctx: UsecaseGroupContext,
  deps: UpdateForReviewDeps,
  args: UpdateForReviewUsecaseArgs,
): Promise<AiExpenseDraftFields> {
  const { fields, wasRegistered, registrationMode } = await validateReviewUpdateRequest(
    ctx,
    deps,
    args,
  );
  const now = Date.now();
  const { currentDraft, currentItems, shouldReinterpretTax } = await prepareReviewUpdateItems({
    ctx,
    deps,
    args,
    fields,
    registrationMode,
    now,
  });
  const { reviewConfidence, classification } = buildReviewClassification({
    args,
    fields,
    registrationMode,
  });
  const patchedDraft = await patchReviewFields({
    deps,
    args,
    currentDraft,
    registrationMode,
    reviewConfidence,
    now,
  });

  if (shouldReinterpretTax) {
    return persistTaxReinterpretedReview({
      ctx,
      deps,
      args,
      currentDraft: patchedDraft,
      currentItems,
      classification,
      wasRegistered,
      now,
    });
  }
  return persistDirectReview({
    ctx,
    deps,
    args,
    fields,
    currentDraft: patchedDraft,
    currentItems,
    classification,
    reviewConfidence,
    wasRegistered,
    now,
  });
}
