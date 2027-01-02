import type { ReceiptItemLineType } from "../../../lib/domain/receipt/discountItems";
import type {
  AmountBasis,
  ReceiptItemTaxConfirmedField,
  TaxRatePercent,
  TaxResolutionStatus,
} from "../../../lib/domain/receipt/tax/types";
import { classifyAiExpenseDraft } from "../../../lib/domain/aiExpenseDrafts/classification";
import { buildDraftReviewState } from "../../../lib/domain/aiExpenseDrafts/draftReviewState";
import { validateReadyDraftForRegistration } from "../../../lib/domain/aiExpenseDrafts/registration";
import type {
  AiExpenseDraftConfidence,
  AiExpenseDraftDocumentType,
  AiExpenseDraftReviewReason,
} from "../../../lib/domain/aiExpenseDrafts/constants";

export type ReceiptReviewItem = {
  /** Lab-owned stable identifier. Array positions are never identifiers. */
  id: string;
  itemName: string;
  amountYen: number;
  memo?: string;
  categoryId?: string;
  lineType?: ReceiptItemLineType;
  discountTargetItemId?: string;
  printedAmountYen?: number;
  amountBasis?: AmountBasis;
  taxRatePercent?: TaxRatePercent | null;
  allocatedTaxYen?: number;
  normalizedAmountYen?: number;
  taxResolutionStatus?: TaxResolutionStatus;
  taxReviewReasons?: string[];
  taxConfirmedFields?: ReceiptItemTaxConfirmedField[];
};

export type ReceiptReviewDraft = {
  revision: number;
  documentType: AiExpenseDraftDocumentType;
  shopName?: string;
  paymentPlace?: string;
  payeeName?: string;
  paymentPurpose?: string;
  date?: string;
  amountYen?: number;
  categoryId?: string;
  registrationMode: "detailed" | "totalOnly";
  confidence: AiExpenseDraftConfidence;
  warnings: string[];
  reviewReasons: AiExpenseDraftReviewReason[];
  multiCategoryConfirmed?: boolean;
  items: ReceiptReviewItem[];
};

export type ReceiptReviewHeaderField =
  | "documentType"
  | "shopName"
  | "paymentPlace"
  | "payeeName"
  | "paymentPurpose"
  | "date"
  | "amountYen"
  | "categoryId"
  | "registrationMode"
  | "multiCategoryConfirmed";

export type ReceiptReviewItemField =
  | "itemName"
  | "memo"
  | "amountYen"
  | "categoryId"
  | "lineType"
  | "discountTargetItemId"
  | "printedAmountYen"
  | "amountBasis"
  | "taxRatePercent"
  | "allocatedTaxYen"
  | "normalizedAmountYen"
  | "taxResolutionStatus"
  | "taxReviewReasons"
  | "taxConfirmedFields";

export type ReceiptReviewCommand =
  | { type: "set_header"; field: ReceiptReviewHeaderField; value: unknown }
  | { type: "set_item"; itemId: string; field: ReceiptReviewItemField; value: unknown }
  | { type: "add_item"; item: ReceiptReviewItem }
  | { type: "remove_item"; itemId: string };

export type ReceiptReviewBatch = {
  operationId: string;
  expectedRevision: number;
  commands: ReceiptReviewCommand[];
};

export type ReceiptReviewChange = {
  command: ReceiptReviewCommand;
  before: unknown;
  after: unknown;
  beforeConfidence?: number;
  beforeIndex?: number;
  afterIndex?: number;
};

export type ReceiptReviewValidation = {
  status: "ready" | "needs_review";
  reviewReasons: AiExpenseDraftReviewReason[];
  amountTax: {
    status: "not_applicable" | "resolved" | "unresolved";
    reasons: string[];
  };
  registration: ReturnType<typeof validateReadyDraftForRegistration>;
};

export type ReceiptReviewQuestion = {
  id: string;
  reason: AiExpenseDraftReviewReason;
  field: string;
  itemId?: string;
};

const questionFields: Record<AiExpenseDraftReviewReason, string> = {
  missing_required_field: "required_field",
  ambiguous_document_type: "documentType",
  ambiguous_category: "categoryId",
  multiple_categories: "categoryId",
  low_confidence: "low_confidence",
  user_confirmation_required: "user_confirmation_required",
  amount_mismatch: "amountYen",
  parse_failed: "parse_failed",
};

function toJudgmentDraft(draft: ReceiptReviewDraft) {
  return {
    groupId: "receipt-review-assistant-lab",
    sourceType: "image_upload" as const,
    status: "needs_review" as const,
    createdAt: 0,
    updatedAt: 0,
    documentType: draft.documentType,
    shopName: draft.shopName,
    paymentPlace: draft.paymentPlace,
    payeeName: draft.payeeName,
    paymentPurpose: draft.paymentPurpose,
    date: draft.date,
    amountYen: draft.amountYen,
    categoryId: draft.categoryId,
    registrationMode: draft.registrationMode,
    confidence: draft.confidence,
    warnings: draft.warnings,
    reviewReasons: draft.reviewReasons,
  };
}

/** Uses the same pure classification, tax and registration rules as the normal review dialog. */
export function validateReceiptReviewDraft(draft: ReceiptReviewDraft): ReceiptReviewValidation {
  const classified = classifyAiExpenseDraft({
    ...draft,
    categoryId: draft.categoryId,
    multiCategoryConfirmed: draft.multiCategoryConfirmed,
    items: draft.items.map((item) => ({
      itemName: item.itemName,
      amountYen: item.amountYen,
      categoryId: item.categoryId,
      lineType: item.lineType,
    })),
  });
  const review = buildDraftReviewState(
    toJudgmentDraft(draft),
    draft.items.map(({ id, ...item }) => ({
      ...item,
      id,
      groupId: "receipt-review-assistant-lab",
      draftId: "lab-draft",
      confidence: {},
      createdAt: 0,
      updatedAt: 0,
    })),
    {
      // Keep only explicit reasons that are not derived from current field values.
      // Classifier and tax judgment recompute missing/category/confidence/mismatch reasons.
      reasons: [
        ...new Set([
          ...classified.reviewReasons,
          ...draft.reviewReasons.filter(
            (reason) => reason === "user_confirmation_required" || reason === "parse_failed",
          ),
        ]),
      ],
      preserveUserConfirmation: true,
    },
  );
  const reviewReasons = review.reviewReasons as AiExpenseDraftReviewReason[];
  const status = review.status;
  return {
    status,
    reviewReasons,
    amountTax: { status: review.judgment.status, reasons: review.judgment.reasons },
    registration: validateReadyDraftForRegistration({
      status,
      date: draft.date,
      amountYen: draft.amountYen,
      categoryId: draft.categoryId,
    }),
  };
}

function valueAllowedForHeader(field: ReceiptReviewHeaderField, value: unknown): boolean {
  if (
    ![
      "documentType",
      "shopName",
      "paymentPlace",
      "payeeName",
      "paymentPurpose",
      "date",
      "amountYen",
      "categoryId",
      "registrationMode",
      "multiCategoryConfirmed",
    ].includes(field)
  )
    return false;
  if (field === "documentType")
    return value === "receipt" || value === "convenience_payment" || value === "unknown";
  if (field === "registrationMode") return value === "detailed" || value === "totalOnly";
  if (field === "multiCategoryConfirmed") return typeof value === "boolean";
  if (field === "amountYen")
    return value === undefined || (typeof value === "number" && Number.isInteger(value));
  return value === undefined || typeof value === "string";
}

function valueAllowedForItem(field: ReceiptReviewItemField, value: unknown): boolean {
  if (
    ![
      "itemName",
      "memo",
      "amountYen",
      "categoryId",
      "lineType",
      "discountTargetItemId",
      "printedAmountYen",
      "amountBasis",
      "taxRatePercent",
      "allocatedTaxYen",
      "normalizedAmountYen",
      "taxResolutionStatus",
      "taxReviewReasons",
      "taxConfirmedFields",
    ].includes(field)
  )
    return false;
  if (["amountYen", "printedAmountYen", "allocatedTaxYen", "normalizedAmountYen"].includes(field))
    return value === undefined || (typeof value === "number" && Number.isInteger(value));
  if (field === "taxRatePercent")
    return value === undefined || value === null || value === 0 || value === 8 || value === 10;
  if (field === "lineType")
    return (
      value === undefined ||
      ["item", "discount", "promotion_adjustment", "unknown"].includes(String(value))
    );
  if (field === "amountBasis")
    return (
      value === undefined || ["tax_included", "tax_excluded", "unknown"].includes(String(value))
    );
  if (field === "taxResolutionStatus")
    return value === undefined || ["resolved", "unresolved"].includes(String(value));
  if (field === "taxReviewReasons" || field === "taxConfirmedFields")
    return (
      value === undefined ||
      (Array.isArray(value) && value.every((entry) => typeof entry === "string"))
    );
  return value === undefined || typeof value === "string";
}

function cloneDraft(draft: ReceiptReviewDraft): ReceiptReviewDraft {
  return {
    ...draft,
    confidence: { ...draft.confidence },
    warnings: [...draft.warnings],
    reviewReasons: [...draft.reviewReasons],
    items: draft.items.map((item) => ({ ...item })),
  };
}

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function isValidStableId(id: unknown): id is string {
  const hasControlCharacter =
    typeof id === "string" &&
    [...id].some((character) => {
      const code = character.charCodeAt(0);
      return code <= 0x1f || code === 0x7f;
    });
  return (
    typeof id === "string" &&
    id.length > 0 &&
    id.length <= 128 &&
    id.trim() === id &&
    !hasControlCharacter
  );
}

function isValidReviewItem(item: unknown): item is ReceiptReviewItem {
  if (!item || typeof item !== "object") return false;
  const value = item as Record<string, unknown>;
  if (!isValidStableId(value.id) || typeof value.itemName !== "string") return false;
  if (value.memo !== undefined && typeof value.memo !== "string") return false;
  if (typeof value.amountYen !== "number" || !Number.isInteger(value.amountYen)) return false;
  for (const field of ["categoryId", "discountTargetItemId"] as const)
    if (value[field] !== undefined && typeof value[field] !== "string") return false;
  for (const field of ["printedAmountYen", "allocatedTaxYen", "normalizedAmountYen"] as const)
    if (
      value[field] !== undefined &&
      (typeof value[field] !== "number" || !Number.isInteger(value[field]))
    )
      return false;
  if (
    value.lineType !== undefined &&
    !["item", "discount", "promotion_adjustment", "unknown"].includes(String(value.lineType))
  )
    return false;
  if (
    value.amountBasis !== undefined &&
    !["tax_included", "tax_excluded", "unknown"].includes(String(value.amountBasis))
  )
    return false;
  if (
    value.taxRatePercent !== undefined &&
    value.taxRatePercent !== null &&
    ![0, 8, 10].includes(Number(value.taxRatePercent))
  )
    return false;
  if (
    value.taxResolutionStatus !== undefined &&
    !["resolved", "unresolved"].includes(String(value.taxResolutionStatus))
  )
    return false;
  for (const field of ["taxReviewReasons", "taxConfirmedFields"] as const)
    if (
      value[field] !== undefined &&
      (!Array.isArray(value[field]) || !value[field].every((entry) => typeof entry === "string"))
    )
      return false;
  return true;
}

export type ApplyReceiptReviewBatchResult =
  | {
      ok: true;
      draft: ReceiptReviewDraft;
      changes: ReceiptReviewChange[];
      validation: ReceiptReviewValidation;
    }
  | {
      ok: false;
      error: "revision_conflict" | "invalid_command" | "ambiguous_target" | "no_changes";
    };

/** Validates every command against a private copy, then publishes one revision or none. */
export function applyReceiptReviewBatch(
  draft: ReceiptReviewDraft,
  batch: ReceiptReviewBatch,
  source: "user" | "assistant" | "system",
): ApplyReceiptReviewBatchResult {
  if (!batch || typeof batch !== "object" || !Array.isArray(batch.commands))
    return { ok: false, error: "invalid_command" };
  if (!isValidStableId(batch.operationId)) return { ok: false, error: "invalid_command" };
  if (!Number.isInteger(batch.expectedRevision) || batch.expectedRevision !== draft.revision)
    return { ok: false, error: "revision_conflict" };
  if (batch.commands.length === 0) return { ok: false, error: "invalid_command" };
  const next = cloneDraft(draft);
  const changes: ReceiptReviewChange[] = [];
  const touchedHeaders = new Set<string>();
  const touchedItemFields = new Set<string>();
  const touchedItemStructures = new Set<string>();
  for (const command of batch.commands) {
    if (!command || typeof command !== "object" || typeof command.type !== "string")
      return { ok: false, error: "invalid_command" };
    if (command.type === "set_header") {
      if (!valueAllowedForHeader(command.field, command.value))
        return { ok: false, error: "invalid_command" };
      if (source === "assistant" && command.field === "multiCategoryConfirmed")
        return { ok: false, error: "invalid_command" };
      if (touchedHeaders.has(command.field)) return { ok: false, error: "invalid_command" };
      touchedHeaders.add(command.field);
      const before = next[command.field];
      if (!sameValue(before, command.value)) {
        (next as unknown as Record<string, unknown>)[command.field] = command.value;
        const confidenceField =
          source !== "system" &&
          (command.field === "shopName" ||
            command.field === "paymentPlace" ||
            command.field === "payeeName" ||
            command.field === "paymentPurpose" ||
            command.field === "date" ||
            command.field === "amountYen" ||
            command.field === "categoryId" ||
            command.field === "documentType")
            ? command.field
            : undefined;
        const beforeConfidence = confidenceField ? next.confidence[confidenceField] : undefined;
        changes.push({
          command,
          before,
          after: command.value,
          ...(confidenceField ? { beforeConfidence } : {}),
        });
        if (confidenceField) next.confidence[confidenceField] = 1;
      }
    } else if (command.type === "set_item") {
      if (!isValidStableId(command.itemId) || !valueAllowedForItem(command.field, command.value))
        return { ok: false, error: "invalid_command" };
      const key = `${command.itemId}:${command.field}`;
      if (touchedItemStructures.has(command.itemId) || touchedItemFields.has(key))
        return { ok: false, error: "invalid_command" };
      touchedItemFields.add(key);
      const matches = next.items.filter((item) => item.id === command.itemId);
      if (matches.length !== 1) return { ok: false, error: "ambiguous_target" };
      const item = matches[0];
      const before = item[command.field];
      if (!sameValue(before, command.value)) {
        (item as unknown as Record<string, unknown>)[command.field] = command.value;
        changes.push({ command, before, after: command.value });
      }
    } else if (command.type === "add_item") {
      if (!isValidReviewItem(command.item)) return { ok: false, error: "invalid_command" };
      if (
        touchedItemStructures.has(command.item.id) ||
        [...touchedItemFields].some((key) => key.startsWith(`${command.item.id}:`))
      )
        return { ok: false, error: "invalid_command" };
      touchedItemStructures.add(command.item.id);
      if (next.items.some((item) => item.id === command.item.id))
        return { ok: false, error: "ambiguous_target" };
      const afterIndex = next.items.length;
      next.items.push({ ...command.item });
      changes.push({ command, before: undefined, after: { ...command.item }, afterIndex });
    } else if (command.type === "remove_item") {
      if (!isValidStableId(command.itemId)) return { ok: false, error: "invalid_command" };
      if (
        touchedItemStructures.has(command.itemId) ||
        [...touchedItemFields].some((key) => key.startsWith(`${command.itemId}:`))
      )
        return { ok: false, error: "invalid_command" };
      touchedItemStructures.add(command.itemId);
      const matches = next.items.filter((item) => item.id === command.itemId);
      if (matches.length !== 1) return { ok: false, error: "ambiguous_target" };
      const beforeIndex = next.items.findIndex((item) => item.id === command.itemId);
      const [removed] = matches;
      next.items = next.items.filter((item) => item.id !== command.itemId);
      changes.push({ command, before: { ...removed }, after: undefined, beforeIndex });
    } else {
      return { ok: false, error: "invalid_command" };
    }
  }
  if (changes.length === 0) return { ok: false, error: "no_changes" };
  const itemCategoryOrStructureChanged = changes.some(
    (change) =>
      change.command.type === "add_item" ||
      change.command.type === "remove_item" ||
      (change.command.type === "set_item" && change.command.field === "categoryId"),
  );
  if (
    itemCategoryOrStructureChanged &&
    !touchedHeaders.has("multiCategoryConfirmed") &&
    next.multiCategoryConfirmed === true
  ) {
    next.multiCategoryConfirmed = false;
    changes.push({
      command: { type: "set_header", field: "multiCategoryConfirmed", value: false },
      before: true,
      after: false,
    });
  }
  next.revision += 1;
  if (source !== "system" && next.warnings.length === 0) {
    next.reviewReasons = next.reviewReasons.filter((reason) => reason !== "low_confidence");
  }
  const validation = validateReceiptReviewDraft(next);
  next.reviewReasons = validation.reviewReasons;
  return { ok: true, draft: next, changes, validation };
}

/** Creates one question for the first unresolved reason; resolved previous questions are not repeated. */
export function buildReceiptReviewQuestion(
  draft: ReceiptReviewDraft,
  previous?: ReceiptReviewQuestion | null,
): ReceiptReviewQuestion | null {
  const validation = validateReceiptReviewDraft(draft);
  const questionPriority: AiExpenseDraftReviewReason[] = [
    "ambiguous_category",
    "amount_mismatch",
    "missing_required_field",
    "ambiguous_document_type",
    "low_confidence",
    "multiple_categories",
    "user_confirmation_required",
    "parse_failed",
  ];
  const reason = questionPriority.find((candidate) => validation.reviewReasons.includes(candidate));
  if (!reason) return null;
  let field = questionFields[reason];
  let itemId: string | undefined;
  if (reason === "ambiguous_category") {
    itemId = draft.items.find((item) => !item.categoryId)?.id;
    if (itemId) field = "categoryId";
  } else if (reason === "missing_required_field") {
    if (!draft.date) field = "date";
    else if (draft.amountYen === undefined || draft.amountYen < 1) field = "amountYen";
    else if (draft.documentType === "convenience_payment") {
      field = !draft.payeeName?.trim() ? "payeeName" : "paymentPurpose";
    } else if (!draft.shopName?.trim() && !draft.payeeName?.trim() && !draft.paymentPlace?.trim()) {
      field = "shopName";
    }
  } else if (reason === "multiple_categories") {
    field = "multiCategoryConfirmed";
  }
  if (previous?.reason === reason && previous.field === field && previous.itemId === itemId)
    return previous;
  return {
    id: `r${draft.revision}:${reason}:${itemId ?? field}`,
    reason,
    field,
    ...(itemId ? { itemId } : {}),
  };
}

export type UndoReceiptReviewChangeResult =
  | {
      ok: true;
      draft: ReceiptReviewDraft;
      changes: ReceiptReviewChange[];
      validation: ReceiptReviewValidation;
    }
  | { ok: false; error: "revision_conflict" | "stale_change" | "ambiguous_target" };

/** Inverts one recorded operation only while its after-values still match, preserving other edits. */
export function undoReceiptReviewChange(
  draft: ReceiptReviewDraft,
  changes: ReceiptReviewChange[],
  expectedRevision: number,
): UndoReceiptReviewChangeResult {
  if (expectedRevision !== draft.revision) return { ok: false, error: "revision_conflict" };
  const next = cloneDraft(draft);
  const inverse: ReceiptReviewChange[] = [];
  for (const change of [...changes].reverse()) {
    const { command, before, after } = change;
    if (command.type === "set_header") {
      if (!sameValue(next[command.field], after)) return { ok: false, error: "stale_change" };
      (next as unknown as Record<string, unknown>)[command.field] = before;
      if (
        "beforeConfidence" in change &&
        (command.field === "shopName" ||
          command.field === "paymentPlace" ||
          command.field === "payeeName" ||
          command.field === "paymentPurpose" ||
          command.field === "date" ||
          command.field === "amountYen" ||
          command.field === "categoryId" ||
          command.field === "documentType")
      ) {
        if (change.beforeConfidence === undefined) {
          delete next.confidence[command.field];
        } else {
          next.confidence[command.field] = change.beforeConfidence;
        }
      }
      inverse.push({ command: { ...command, value: before }, before: after, after: before });
    } else if (command.type === "set_item") {
      const matches = next.items.filter((item) => item.id === command.itemId);
      if (matches.length !== 1) return { ok: false, error: "ambiguous_target" };
      if (!sameValue(matches[0][command.field], after)) return { ok: false, error: "stale_change" };
      (matches[0] as unknown as Record<string, unknown>)[command.field] = before;
      inverse.push({ command: { ...command, value: before }, before: after, after: before });
    } else if (command.type === "add_item") {
      const matches = next.items.filter((item) => item.id === command.item.id);
      if (matches.length !== 1 || !sameValue(matches[0], after))
        return { ok: false, error: "stale_change" };
      next.items = next.items.filter((item) => item.id !== command.item.id);
      inverse.push({
        command: { type: "remove_item", itemId: command.item.id },
        before: after,
        after: undefined,
        beforeIndex: change.afterIndex,
      });
    } else {
      if (next.items.some((item) => item.id === command.itemId))
        return { ok: false, error: "ambiguous_target" };
      if (!before || typeof before !== "object") return { ok: false, error: "stale_change" };
      const beforeIndex = Math.max(
        0,
        Math.min(change.beforeIndex ?? next.items.length, next.items.length),
      );
      next.items.splice(beforeIndex, 0, { ...(before as ReceiptReviewItem) });
      inverse.push({
        command: { type: "add_item", item: before as ReceiptReviewItem },
        before: undefined,
        after: before,
        afterIndex: beforeIndex,
      });
    }
  }
  const undoTouchedCategoryOrStructure = changes.some(
    (change) =>
      change.command.type === "add_item" ||
      change.command.type === "remove_item" ||
      (change.command.type === "set_item" && change.command.field === "categoryId"),
  );
  const undoExplicitlyRestoredMultiCategory = changes.some(
    (change) =>
      change.command.type === "set_header" && change.command.field === "multiCategoryConfirmed",
  );
  if (
    undoTouchedCategoryOrStructure &&
    !undoExplicitlyRestoredMultiCategory &&
    next.multiCategoryConfirmed === true
  ) {
    next.multiCategoryConfirmed = false;
    inverse.push({
      command: { type: "set_header", field: "multiCategoryConfirmed", value: false },
      before: true,
      after: false,
    });
  }
  next.revision += 1;
  const validation = validateReceiptReviewDraft(next);
  next.reviewReasons = validation.reviewReasons;
  return { ok: true, draft: next, changes: inverse, validation };
}
