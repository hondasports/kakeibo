import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { components } from "./_generated/api";
import { createThread } from "@convex-dev/agent";
import {
  applyReceiptReviewBatch,
  buildReceiptReviewQuestion,
  undoReceiptReviewChange,
  validateReceiptReviewDraft,
  type ReceiptReviewBatch,
  type ReceiptReviewChange,
  type ReceiptReviewCommand,
  type ReceiptReviewDraft,
  type ReceiptReviewQuestion,
} from "../shared";
import { createCapabilityRecord, requireLabMember, requireSessionAccess } from "./auth";
import { receiptReviewFixtures } from "../shared/fixtures";

const command = v.any();
const questionArg = v.union(
  v.object({
    id: v.string(),
    reason: v.string(),
    field: v.string(),
    itemId: v.optional(v.string()),
  }),
  v.null(),
);

const MAX_REQUESTS_PER_HOUR = 24;
const MIN_REQUEST_INTERVAL_MS = 1_000;
const REQUEST_WINDOW_MS = 60 * 60 * 1000;
const CATEGORIES = new Set(["food", "household", "transport", "other"]);
const HEADER_FIELDS = new Set([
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
]);
const ITEM_FIELDS = new Set([
  "itemName",
  "amountYen",
  "categoryId",
  "memo",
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
]);

function validateCommandBounds(commands: ReceiptReviewCommand[]): string | null {
  if (commands.length < 1 || commands.length > 20) return "invalid_command";
  const integerAmount = (value: unknown) =>
    typeof value === "number" && Number.isInteger(value) && Math.abs(value) <= 10_000_000;
  const text = (value: unknown, max: number, allowEmpty = true) =>
    typeof value === "string" && value.length <= max && (allowEmpty || value.trim().length > 0);
  const category = (value: unknown) => typeof value === "string" && CATEGORIES.has(value);
  const hasOnlyKeys = (value: Record<string, unknown>, allowed: string[]) =>
    Object.keys(value).every((key) => allowed.includes(key));
  const validItem = (value: unknown): boolean => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const item = value as Record<string, unknown>;
    const allowed = new Set([
      "id",
      "itemName",
      "amountYen",
      "categoryId",
      "memo",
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
    ]);
    if (Object.keys(item).some((key) => !allowed.has(key))) return false;
    return (
      text(item.id, 80, false) &&
      text(item.itemName, 200, false) &&
      integerAmount(item.amountYen) &&
      (item.categoryId === undefined || category(item.categoryId)) &&
      (item.memo === undefined || text(item.memo, 300)) &&
      (item.lineType === undefined ||
        ["item", "discount", "promotion_adjustment", "unknown"].includes(String(item.lineType))) &&
      (item.discountTargetItemId === undefined || text(item.discountTargetItemId, 80, false)) &&
      (item.printedAmountYen === undefined || integerAmount(item.printedAmountYen)) &&
      (item.amountBasis === undefined ||
        ["tax_included", "tax_excluded", "unknown"].includes(String(item.amountBasis))) &&
      (item.taxRatePercent === undefined ||
        item.taxRatePercent === null ||
        [0, 8, 10].includes(Number(item.taxRatePercent))) &&
      (item.allocatedTaxYen === undefined || integerAmount(item.allocatedTaxYen)) &&
      (item.normalizedAmountYen === undefined || integerAmount(item.normalizedAmountYen)) &&
      (item.taxResolutionStatus === undefined ||
        ["resolved", "unresolved"].includes(String(item.taxResolutionStatus))) &&
      (item.taxReviewReasons === undefined ||
        (Array.isArray(item.taxReviewReasons) &&
          item.taxReviewReasons.length <= 20 &&
          item.taxReviewReasons.every((entry) => text(entry, 80)))) &&
      (item.taxConfirmedFields === undefined ||
        (Array.isArray(item.taxConfirmedFields) &&
          item.taxConfirmedFields.length <= 2 &&
          item.taxConfirmedFields.every((entry) =>
            ["amountBasis", "taxRatePercent"].includes(String(entry)),
          )))
    );
  };
  for (const command of commands) {
    if (!command || typeof command !== "object" || Array.isArray(command)) return "invalid_command";
    const record = command as unknown as Record<string, unknown>;
    if (command.type === "add_item") {
      if (!hasOnlyKeys(record, ["type", "item"])) return "invalid_command";
      if (!validItem(command.item)) return "invalid_command";
      continue;
    }
    if (command.type === "remove_item") {
      if (!hasOnlyKeys(record, ["type", "itemId"]) || !text(command.itemId, 80, false))
        return "invalid_command";
      continue;
    }
    if (command.type === "set_header") {
      if (!hasOnlyKeys(record, ["type", "field", "value"]) || !HEADER_FIELDS.has(command.field))
        return "invalid_command";
      const value = command.value;
      if (
        command.field === "documentType" &&
        !["receipt", "convenience_payment", "unknown"].includes(String(value))
      )
        return "invalid_command";
      if (
        command.field === "registrationMode" &&
        !["detailed", "totalOnly"].includes(String(value))
      )
        return "invalid_command";
      if (command.field === "multiCategoryConfirmed" && typeof value !== "boolean")
        return "invalid_command";
      if (
        command.field === "amountYen" &&
        value !== undefined &&
        (!integerAmount(value) || Number(value) < 0)
      )
        return "invalid_command";
      if (command.field === "categoryId" && value !== undefined && !category(value))
        return "invalid_command";
      if (
        command.field === "date" &&
        value !== undefined &&
        (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
      )
        return "invalid_command";
      if (
        ![
          "documentType",
          "registrationMode",
          "multiCategoryConfirmed",
          "amountYen",
          "categoryId",
          "date",
        ].includes(command.field) &&
        value !== undefined &&
        !text(value, 300)
      )
        return "invalid_command";
      continue;
    }
    if (command.type === "set_item") {
      if (
        !hasOnlyKeys(record, ["type", "itemId", "field", "value"]) ||
        !ITEM_FIELDS.has(command.field) ||
        !text(command.itemId, 80, false)
      )
        return "invalid_command";
      const value = command.value;
      if (
        ["amountYen", "printedAmountYen", "allocatedTaxYen", "normalizedAmountYen"].includes(
          command.field,
        ) &&
        value !== undefined &&
        !integerAmount(value)
      )
        return "invalid_command";
      if (command.field === "itemName" && value !== undefined && !text(value, 200, false))
        return "invalid_command";
      if (command.field === "categoryId" && value !== undefined && !category(value))
        return "invalid_command";
      if (command.field === "memo" && value !== undefined && !text(value, 300))
        return "invalid_command";
      if (
        command.field === "discountTargetItemId" &&
        value !== undefined &&
        !text(value, 80, false)
      )
        return "invalid_command";
      if (
        command.field === "lineType" &&
        value !== undefined &&
        !["item", "discount", "promotion_adjustment", "unknown"].includes(String(value))
      )
        return "invalid_command";
      if (
        command.field === "amountBasis" &&
        value !== undefined &&
        !["tax_included", "tax_excluded", "unknown"].includes(String(value))
      )
        return "invalid_command";
      if (
        command.field === "taxRatePercent" &&
        value !== undefined &&
        value !== null &&
        ![0, 8, 10].includes(Number(value))
      )
        return "invalid_command";
      if (
        command.field === "taxResolutionStatus" &&
        value !== undefined &&
        !["resolved", "unresolved"].includes(String(value))
      )
        return "invalid_command";
      if (
        ["taxReviewReasons", "taxConfirmedFields"].includes(command.field) &&
        value !== undefined &&
        (!Array.isArray(value) || value.length > 20 || value.some((entry) => !text(entry, 80)))
      )
        return "invalid_command";
      continue;
    }
    return "invalid_command";
  }
  return null;
}

function assertOperationId(operationId: string): void {
  if (operationId.length < 1 || operationId.length > 128 || !operationId.trim()) {
    throw new ConvexError("Invalid operation id");
  }
}

async function findEventByOperation(
  ctx: Parameters<typeof requireLabMember>[0],
  sessionId: Id<"labReviewSessions">,
  operationId: string,
) {
  return await ctx.db
    .query("labReviewEvents")
    .withIndex("by_session_and_operation", (q) =>
      q.eq("sessionId", sessionId).eq("operationId", operationId),
    )
    .unique();
}

async function readQuestion(
  ctx: Parameters<typeof requireLabMember>[0],
  sessionId: Id<"labReviewSessions">,
) {
  return await ctx.db
    .query("labReviewQuestions")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .unique();
}

export const createLocalCapability = mutation({
  args: {},
  handler: async (ctx) => {
    const { capability, expiresAt } = await createCapabilityRecord(ctx);
    return { capability, expiresAt };
  },
});

async function insertSessionWithDraft(
  ctx: MutationCtx,
  member: { userId: string },
  group: { _id: Id<"labReviewGroups"> },
  sourceDraft: ReceiptReviewDraft,
) {
  const normalized: ReceiptReviewDraft = {
    ...sourceDraft,
    revision: 0,
    warnings: [...sourceDraft.warnings],
    reviewReasons: [...sourceDraft.reviewReasons],
    confidence: { ...sourceDraft.confidence },
    items: sourceDraft.items.map((item) => ({ ...item })),
  };
  const validation = validateReceiptReviewDraft(normalized);
  normalized.reviewReasons = validation.reviewReasons;
  const now = Date.now();
  const status: "ready" | "reviewing" = validation.status === "ready" ? "ready" : "reviewing";
  const threadId = await createThread(ctx, components.agent, {
    title: "Receipt review lab session",
  });
  const sessionId = await ctx.db.insert("labReviewSessions", {
    ownerId: member.userId,
    groupId: group._id,
    threadId,
    revision: 0,
    lastContextRevision: 0,
    status,
    draft: normalized,
    createdAt: now,
    updatedAt: now,
  });
  const initialQuestion = buildReceiptReviewQuestion(normalized);
  if (status === "reviewing" && initialQuestion) {
    await ctx.db.insert("labReviewQuestions", {
      sessionId,
      question: initialQuestion,
      revision: 0,
      updatedAt: now,
    });
  }
  return { sessionId, revision: 0, status };
}

export const createSession = mutation({
  args: {
    capability: v.string(),
    fixtureId: v.union(
      v.literal("ready"),
      v.literal("categoryReview"),
      v.literal("lowConfidence"),
      v.literal("userConfirmation"),
      v.literal("includedTax"),
      v.literal("excludedTax"),
      v.literal("discount"),
    ),
  },
  handler: async (ctx, args) => {
    const { member, group } = await requireLabMember(ctx, args.capability);
    return insertSessionWithDraft(ctx, member, group, receiptReviewFixtures[args.fixtureId]);
  },
});

export const reserveImageAnalysis = internalMutation({
  args: { capability: v.string() },
  handler: async (ctx, args) => {
    const { member } = await requireLabMember(ctx, args.capability);
    const now = Date.now();
    const usage = await ctx.db
      .query("labReviewUsage")
      .withIndex("by_member", (q) => q.eq("memberId", member._id))
      .unique();
    const windowIsCurrent = Boolean(usage && now - usage.windowStart < REQUEST_WINDOW_MS);
    const count = usage && windowIsCurrent ? usage.count : 0;
    if (usage && count >= MAX_REQUESTS_PER_HOUR) {
      return {
        accepted: false,
        reason: "rate_limited" as const,
        retryAfterMs: Math.max(1, usage.windowStart + REQUEST_WINDOW_MS - now),
      };
    }
    if (usage && now - usage.lastRequestAt < MIN_REQUEST_INTERVAL_MS) {
      return {
        accepted: false,
        reason: "rate_limited" as const,
        retryAfterMs: MIN_REQUEST_INTERVAL_MS - (now - usage.lastRequestAt),
      };
    }
    if (usage) {
      await ctx.db.patch(usage._id, {
        windowStart: windowIsCurrent ? usage.windowStart : now,
        count: count + 1,
        lastRequestAt: now,
      });
    } else {
      await ctx.db.insert("labReviewUsage", {
        memberId: member._id,
        windowStart: now,
        count: 1,
        lastRequestAt: now,
      });
    }
    return { accepted: true };
  },
});

export const createSessionFromDraft = internalMutation({
  args: {
    capability: v.string(),
    draft: v.any(),
  },
  handler: async (ctx, args) => {
    const { member, group } = await requireLabMember(ctx, args.capability);
    return insertSessionWithDraft(ctx, member, group, args.draft as ReceiptReviewDraft);
  },
});

export const getSession = query({
  args: { capability: v.string(), sessionId: v.id("labReviewSessions") },
  handler: async (ctx, args) => {
    const { session } = await requireSessionAccess(ctx, args.capability, args.sessionId);
    const [questionDoc, registrations, events, pendingProposals] = await Promise.all([
      readQuestion(ctx, session._id),
      ctx.db
        .query("labReviewRegistrations")
        .withIndex("by_session", (q) => q.eq("sessionId", session._id))
        .take(1),
      ctx.db
        .query("labReviewEvents")
        .withIndex("by_session_and_revision", (q) => q.eq("sessionId", session._id))
        .order("desc")
        .take(50),
      ctx.db
        .query("labReviewProposals")
        .withIndex("by_session_and_status_and_created_at", (q) =>
          q.eq("sessionId", session._id).eq("status", "pending"),
        )
        .order("desc")
        .take(20),
    ]);
    return {
      session: {
        _id: session._id,
        revision: session.revision,
        status: session.status,
        threadId: session.threadId ?? null,
        activeRequestId: session.activeRequestId ?? null,
      },
      draft: session.draft as ReceiptReviewDraft,
      question: (questionDoc?.question as ReceiptReviewQuestion | undefined) ?? null,
      recentEvents: events.reverse(),
      registration: registrations[0] ?? null,
      pendingProposal:
        pendingProposals.find(
          (proposal) =>
            proposal.expectedRevision === session.revision &&
            proposal.requestId === session.lastRequestId,
        ) ?? null,
    };
  },
});

export const getSessionForCapability = internalQuery({
  args: { capability: v.string(), sessionId: v.id("labReviewSessions") },
  handler: async (ctx, args) => {
    const { session } = await requireSessionAccess(ctx, args.capability, args.sessionId);
    return session;
  },
});

export const commitManualChange = mutation({
  args: {
    capability: v.string(),
    sessionId: v.id("labReviewSessions"),
    operationId: v.string(),
    expectedRevision: v.number(),
    commands: v.array(command),
  },
  handler: async (ctx, args) => {
    assertOperationId(args.operationId);
    const { session } = await requireSessionAccess(ctx, args.capability, args.sessionId);
    const prior = await findEventByOperation(ctx, session._id, args.operationId);
    if (prior)
      return {
        ok: true as const,
        alreadyApplied: true,
        revision: prior.revision,
      };
    if (session.status === "registered")
      return { ok: false as const, error: "invalid_state" as const };
    const commandError = validateCommandBounds(args.commands as ReceiptReviewCommand[]);
    if (commandError) return { ok: false as const, error: commandError };
    const batch: ReceiptReviewBatch = {
      operationId: args.operationId,
      expectedRevision: args.expectedRevision,
      commands: args.commands as ReceiptReviewCommand[],
    };
    const applied = applyReceiptReviewBatch(session.draft as ReceiptReviewDraft, batch, "user");
    if (!applied.ok) return { ok: false as const, error: applied.error };
    const now = Date.now();
    const questionDoc = await readQuestion(ctx, session._id);
    const previousQuestion = (questionDoc?.question as ReceiptReviewQuestion | undefined) ?? null;
    const nextQuestion = buildReceiptReviewQuestion(applied.draft, previousQuestion);
    const questionResolved = Boolean(
      previousQuestion && (!nextQuestion || nextQuestion.id !== previousQuestion.id),
    );
    const nextStatus = applied.validation.status === "ready" ? "ready" : "reviewing";
    await ctx.db.patch(session._id, {
      draft: applied.draft,
      revision: applied.draft.revision,
      status: nextStatus,
      activeRequestId: questionResolved ? undefined : session.activeRequestId,
      updatedAt: now,
    });
    if (nextQuestion && questionDoc) {
      await ctx.db.patch(questionDoc._id, {
        question: nextQuestion,
        revision: applied.draft.revision,
        updatedAt: now,
      });
    } else if (!nextQuestion && questionDoc) {
      await ctx.db.delete(questionDoc._id);
    } else if (nextQuestion) {
      await ctx.db.insert("labReviewQuestions", {
        sessionId: session._id,
        question: nextQuestion,
        revision: applied.draft.revision,
        updatedAt: now,
      });
    }
    await ctx.db.insert("labReviewEvents", {
      sessionId: session._id,
      revision: applied.draft.revision,
      operationId: args.operationId,
      source: "user",
      changes: applied.changes,
      createdAt: now,
    });
    return {
      ok: true as const,
      alreadyApplied: false,
      revision: applied.draft.revision,
      draft: applied.draft,
      changes: applied.changes,
      validation: applied.validation,
      questionResolved,
    };
  },
});

export const applyProposal = mutation({
  args: {
    capability: v.string(),
    sessionId: v.id("labReviewSessions"),
    proposalId: v.id("labReviewProposals"),
    operationId: v.string(),
    expectedRevision: v.number(),
  },
  handler: async (ctx, args) => {
    assertOperationId(args.operationId);
    const { session } = await requireSessionAccess(ctx, args.capability, args.sessionId);
    const prior = await findEventByOperation(ctx, session._id, args.operationId);
    if (prior)
      return {
        ok: true as const,
        alreadyApplied: true,
        revision: prior.revision,
      };
    const proposal = await ctx.db.get(args.proposalId);
    if (!proposal || proposal.sessionId !== session._id || proposal.status !== "pending") {
      return { ok: false as const, error: "not_found" as const };
    }
    if (proposal.requestId !== session.lastRequestId) {
      await ctx.db.patch(proposal._id, { status: "stale" });
      return { ok: false as const, error: "stale_proposal" as const };
    }
    if (
      proposal.expectedRevision !== args.expectedRevision ||
      session.revision !== args.expectedRevision
    ) {
      await ctx.db.patch(proposal._id, { status: "stale" });
      return { ok: false as const, error: "revision_conflict" as const };
    }
    if (session.status === "registered")
      return { ok: false as const, error: "invalid_state" as const };
    const commandError = validateCommandBounds(proposal.commands as ReceiptReviewCommand[]);
    if (commandError) return { ok: false as const, error: commandError };
    const applied = applyReceiptReviewBatch(
      session.draft as ReceiptReviewDraft,
      {
        operationId: args.operationId,
        expectedRevision: args.expectedRevision,
        commands: proposal.commands as ReceiptReviewCommand[],
      },
      "assistant",
    );
    if (!applied.ok) {
      if (applied.error === "revision_conflict")
        await ctx.db.patch(proposal._id, { status: "stale" });
      return { ok: false as const, error: applied.error };
    }
    const now = Date.now();
    const questionDoc = await readQuestion(ctx, session._id);
    const previousQuestion = (questionDoc?.question as ReceiptReviewQuestion | undefined) ?? null;
    const nextQuestion = buildReceiptReviewQuestion(applied.draft, previousQuestion);
    const nextStatus = applied.validation.status === "ready" ? "ready" : "reviewing";
    await ctx.db.patch(session._id, {
      draft: applied.draft,
      revision: applied.draft.revision,
      status: nextStatus,
      activeRequestId: undefined,
      updatedAt: now,
    });
    if (nextQuestion) {
      if (questionDoc)
        await ctx.db.patch(questionDoc._id, {
          question: nextQuestion,
          revision: applied.draft.revision,
          updatedAt: now,
        });
      else
        await ctx.db.insert("labReviewQuestions", {
          sessionId: session._id,
          question: nextQuestion,
          revision: applied.draft.revision,
          updatedAt: now,
        });
    } else if (questionDoc) {
      await ctx.db.delete(questionDoc._id);
    }
    await ctx.db.patch(proposal._id, { status: "applied" });
    await ctx.db.insert("labReviewEvents", {
      sessionId: session._id,
      revision: applied.draft.revision,
      operationId: args.operationId,
      source: "assistant",
      changes: applied.changes,
      createdAt: now,
    });
    return {
      ok: true as const,
      alreadyApplied: false,
      revision: applied.draft.revision,
      draft: applied.draft,
      changes: applied.changes,
      validation: applied.validation,
    };
  },
});

export const undoAssistantChange = mutation({
  args: {
    capability: v.string(),
    sessionId: v.id("labReviewSessions"),
    operationId: v.string(),
    expectedRevision: v.number(),
    eventRevision: v.number(),
  },
  handler: async (ctx, args) => {
    assertOperationId(args.operationId);
    const { session } = await requireSessionAccess(ctx, args.capability, args.sessionId);
    const prior = await findEventByOperation(ctx, session._id, args.operationId);
    if (prior)
      return {
        ok: true as const,
        alreadyApplied: true,
        revision: prior.revision,
      };
    if (session.status === "registered")
      return { ok: false as const, error: "invalid_state" as const };
    const event = await ctx.db
      .query("labReviewEvents")
      .withIndex("by_session_and_revision", (q) =>
        q.eq("sessionId", session._id).eq("revision", args.eventRevision),
      )
      .unique();
    if (!event || event.source !== "assistant")
      return { ok: false as const, error: "not_found" as const };
    const undone = undoReceiptReviewChange(
      session.draft as ReceiptReviewDraft,
      event.changes as ReceiptReviewChange[],
      args.expectedRevision,
    );
    if (!undone.ok) return { ok: false as const, error: undone.error };
    const now = Date.now();
    const questionDoc = await readQuestion(ctx, session._id);
    const previousQuestion = (questionDoc?.question as ReceiptReviewQuestion | undefined) ?? null;
    const nextQuestion = buildReceiptReviewQuestion(undone.draft, previousQuestion);
    await ctx.db.patch(session._id, {
      draft: undone.draft,
      revision: undone.draft.revision,
      status: undone.validation.status === "ready" ? "ready" : "reviewing",
      activeRequestId: undefined,
      updatedAt: now,
    });
    if (nextQuestion) {
      if (questionDoc)
        await ctx.db.patch(questionDoc._id, {
          question: nextQuestion,
          revision: undone.draft.revision,
          updatedAt: now,
        });
      else
        await ctx.db.insert("labReviewQuestions", {
          sessionId: session._id,
          question: nextQuestion,
          revision: undone.draft.revision,
          updatedAt: now,
        });
    } else if (questionDoc) {
      await ctx.db.delete(questionDoc._id);
    }
    await ctx.db.insert("labReviewEvents", {
      sessionId: session._id,
      revision: undone.draft.revision,
      operationId: args.operationId,
      source: "user",
      changes: undone.changes,
      createdAt: now,
    });
    return {
      ok: true as const,
      alreadyApplied: false,
      revision: undone.draft.revision,
      draft: undone.draft,
      changes: undone.changes,
      validation: undone.validation,
    };
  },
});

export const confirmRegistration = mutation({
  args: {
    capability: v.string(),
    sessionId: v.id("labReviewSessions"),
    operationId: v.string(),
    expectedRevision: v.number(),
  },
  handler: async (ctx, args) => {
    assertOperationId(args.operationId);
    const { session } = await requireSessionAccess(ctx, args.capability, args.sessionId);
    const previous = await ctx.db
      .query("labReviewRegistrations")
      .withIndex("by_session", (q) => q.eq("sessionId", session._id))
      .unique();
    if (previous)
      return {
        ok: true as const,
        alreadyRegistered: true,
        registration: previous,
      };
    if (session.revision !== args.expectedRevision)
      return { ok: false as const, error: "revision_conflict" as const };
    if (session.status === "registered")
      return { ok: false as const, error: "already_registered" as const };
    const validation = validateReceiptReviewDraft(session.draft as ReceiptReviewDraft);
    if (validation.status !== "ready") return { ok: false as const, error: "not_ready" as const };
    if (!validation.registration.success)
      return { ok: false as const, error: validation.registration.error };
    const now = Date.now();
    const snapshot = session.draft as ReceiptReviewDraft;
    const registrationId = await ctx.db.insert("labReviewRegistrations", {
      sessionId: session._id,
      confirmedRevision: session.revision,
      snapshot,
      registeredAt: now,
    });
    await ctx.db.patch(session._id, {
      status: "registered",
      activeRequestId: undefined,
      updatedAt: now,
    });
    const registration = await ctx.db.get(registrationId);
    return { ok: true as const, alreadyRegistered: false, registration };
  },
});

export const reserveGeneration = internalMutation({
  args: {
    capability: v.string(),
    sessionId: v.id("labReviewSessions"),
    requestId: v.string(),
    kind: v.union(v.literal("message"), v.literal("continue")),
    expectedRevision: v.number(),
  },
  handler: async (ctx, args) => {
    assertOperationId(args.requestId);
    const { member, session } = await requireSessionAccess(ctx, args.capability, args.sessionId);
    const existing = await ctx.db
      .query("labReviewRequests")
      .withIndex("by_session_and_request", (q) =>
        q.eq("sessionId", session._id).eq("requestId", args.requestId),
      )
      .unique();
    if (existing)
      return {
        accepted: false,
        duplicate: true,
        currentRevision: session.revision,
        threadId: session.threadId ?? null,
      };
    if (
      session.status === "registered" ||
      (session.status === "ready" && args.kind === "continue")
    ) {
      return {
        accepted: false,
        duplicate: false,
        reason: "not_reviewing",
        currentRevision: session.revision,
        threadId: session.threadId ?? null,
      };
    }
    if (args.expectedRevision !== session.revision) {
      return {
        accepted: false,
        duplicate: false,
        reason: "revision_conflict",
        currentRevision: session.revision,
        threadId: session.threadId ?? null,
      };
    }

    const now = Date.now();
    const usage = await ctx.db
      .query("labReviewUsage")
      .withIndex("by_member", (q) => q.eq("memberId", member._id))
      .unique();
    const windowIsCurrent = Boolean(usage && now - usage.windowStart < REQUEST_WINDOW_MS);
    const count = usage && windowIsCurrent ? usage.count : 0;
    if (usage && count >= MAX_REQUESTS_PER_HOUR) {
      return {
        accepted: false,
        duplicate: false,
        reason: "rate_limited",
        retryAfterMs: Math.max(1, usage.windowStart + REQUEST_WINDOW_MS - now),
        currentRevision: session.revision,
        threadId: session.threadId ?? null,
      };
    }
    if (usage && now - usage.lastRequestAt < MIN_REQUEST_INTERVAL_MS) {
      return {
        accepted: false,
        duplicate: false,
        reason: "rate_limited",
        retryAfterMs: MIN_REQUEST_INTERVAL_MS - (now - usage.lastRequestAt),
        currentRevision: session.revision,
        threadId: session.threadId ?? null,
      };
    }

    if (session.activeRequestId) {
      const active = await ctx.db
        .query("labReviewRequests")
        .withIndex("by_session_and_request", (q) =>
          q.eq("sessionId", session._id).eq("requestId", session.activeRequestId!),
        )
        .unique();
      if (active?.status === "active")
        await ctx.db.patch(active._id, { status: "stale", updatedAt: now });
    }
    await ctx.db.insert("labReviewRequests", {
      sessionId: session._id,
      requestId: args.requestId,
      kind: args.kind,
      expectedRevision: session.revision,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(session._id, {
      activeRequestId: args.requestId,
      lastRequestId: args.requestId,
      updatedAt: now,
    });
    if (usage) {
      await ctx.db.patch(usage._id, {
        windowStart: windowIsCurrent ? usage.windowStart : now,
        count: count + 1,
        lastRequestAt: now,
      });
    } else {
      await ctx.db.insert("labReviewUsage", {
        memberId: member._id,
        windowStart: now,
        count: 1,
        lastRequestAt: now,
      });
    }
    return {
      accepted: true,
      duplicate: false,
      currentRevision: session.revision,
      threadId: session.threadId ?? null,
    };
  },
});

export const attachThread = internalMutation({
  args: {
    capability: v.string(),
    sessionId: v.id("labReviewSessions"),
    requestId: v.string(),
    threadId: v.string(),
  },
  handler: async (ctx, args) => {
    const { session } = await requireSessionAccess(ctx, args.capability, args.sessionId);
    const current = session.activeRequestId === args.requestId;
    if (!current || session.status === "registered")
      return { attached: false, currentRevision: session.revision };
    if (session.threadId && session.threadId !== args.threadId)
      return { attached: false, currentRevision: session.revision };
    await ctx.db.patch(session._id, {
      threadId: args.threadId,
      updatedAt: Date.now(),
    });
    return { attached: true };
  },
});

export const getTurnContext = internalQuery({
  args: {
    capability: v.string(),
    sessionId: v.id("labReviewSessions"),
    requestId: v.string(),
  },
  handler: async (ctx, args) => {
    const { session } = await requireSessionAccess(ctx, args.capability, args.sessionId);
    const current =
      session.activeRequestId === args.requestId &&
      (session.status === "reviewing" || session.status === "ready");
    const questionDoc = await readQuestion(ctx, session._id);
    const events = await ctx.db
      .query("labReviewEvents")
      .withIndex("by_session_and_revision", (q) =>
        q.eq("sessionId", session._id).gt("revision", session.lastContextRevision),
      )
      .take(50);
    const recentAssistantEvents = await ctx.db
      .query("labReviewEvents")
      .withIndex("by_session_and_revision", (q) => q.eq("sessionId", session._id))
      .order("desc")
      .take(50);
    return {
      current,
      revision: session.revision,
      draft: session.draft as ReceiptReviewDraft,
      question: (questionDoc?.question as ReceiptReviewQuestion | undefined) ?? null,
      eventsSinceContext: events,
      recentAssistantEvents: recentAssistantEvents
        .filter((event) => event.source === "assistant")
        .reverse(),
      status: session.status,
      threadId: session.threadId ?? null,
    };
  },
});

export const saveQuestion = internalMutation({
  args: {
    capability: v.string(),
    sessionId: v.id("labReviewSessions"),
    requestId: v.string(),
    expectedRevision: v.number(),
    question: questionArg,
  },
  handler: async (ctx, args) => {
    const { session } = await requireSessionAccess(ctx, args.capability, args.sessionId);
    const current =
      session.activeRequestId === args.requestId &&
      session.revision === args.expectedRevision &&
      (session.status === "reviewing" || session.status === "ready");
    if (!current) return { saved: false, currentRevision: session.revision };
    const prior = await readQuestion(ctx, session._id);
    if (args.question === null) {
      if (prior) await ctx.db.delete(prior._id);
    } else if (prior) {
      await ctx.db.patch(prior._id, {
        question: args.question,
        revision: session.revision,
        updatedAt: Date.now(),
      });
    } else {
      await ctx.db.insert("labReviewQuestions", {
        sessionId: session._id,
        question: args.question,
        revision: session.revision,
        updatedAt: Date.now(),
      });
    }
    await ctx.db.patch(session._id, {
      lastContextRevision: session.revision,
      updatedAt: Date.now(),
    });
    return { saved: true, currentRevision: session.revision };
  },
});

export const saveProposal = internalMutation({
  args: {
    capability: v.string(),
    sessionId: v.id("labReviewSessions"),
    requestId: v.string(),
    expectedRevision: v.number(),
    commands: v.array(command),
  },
  handler: async (ctx, args) => {
    const { session } = await requireSessionAccess(ctx, args.capability, args.sessionId);
    const current =
      session.activeRequestId === args.requestId &&
      session.revision === args.expectedRevision &&
      (session.status === "reviewing" || session.status === "ready");
    if (!current)
      return {
        saved: false,
        currentRevision: session.revision,
        proposalId: null,
      };
    const existing = await ctx.db
      .query("labReviewProposals")
      .withIndex("by_session_and_request", (q) =>
        q.eq("sessionId", session._id).eq("requestId", args.requestId),
      )
      .unique();
    if (existing)
      return {
        saved: existing.status === "pending",
        currentRevision: session.revision,
        proposalId: existing._id,
      };
    if (validateCommandBounds(args.commands as ReceiptReviewCommand[])) {
      return {
        saved: false,
        currentRevision: session.revision,
        proposalId: null,
      };
    }
    const preview = applyReceiptReviewBatch(
      session.draft as ReceiptReviewDraft,
      {
        operationId: args.requestId,
        expectedRevision: args.expectedRevision,
        commands: args.commands as ReceiptReviewCommand[],
      },
      "assistant",
    );
    if (!preview.ok)
      return {
        saved: false,
        currentRevision: session.revision,
        proposalId: null,
      };
    const proposalId = await ctx.db.insert("labReviewProposals", {
      sessionId: session._id,
      requestId: args.requestId,
      expectedRevision: args.expectedRevision,
      commands: args.commands,
      status: "pending",
      createdAt: Date.now(),
    });
    await ctx.db.patch(session._id, {
      lastContextRevision: session.revision,
      updatedAt: Date.now(),
    });
    return { saved: true, currentRevision: session.revision, proposalId };
  },
});

export const finishGeneration = internalMutation({
  args: {
    capability: v.string(),
    sessionId: v.id("labReviewSessions"),
    requestId: v.string(),
    outcome: v.union(v.literal("completed"), v.literal("failed")),
    consumedRevision: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { session } = await requireSessionAccess(ctx, args.capability, args.sessionId);
    const request = await ctx.db
      .query("labReviewRequests")
      .withIndex("by_session_and_request", (q) =>
        q.eq("sessionId", session._id).eq("requestId", args.requestId),
      )
      .unique();
    if (!request) return { finished: false };
    if (request.status === "active") {
      await ctx.db.patch(request._id, {
        status: args.outcome,
        updatedAt: Date.now(),
      });
    }
    if (session.activeRequestId === args.requestId) {
      const nextContextRevision =
        args.consumedRevision !== undefined
          ? Math.max(session.lastContextRevision, Math.min(args.consumedRevision, session.revision))
          : session.lastContextRevision;
      await ctx.db.patch(session._id, {
        activeRequestId: undefined,
        lastContextRevision: nextContextRevision,
        updatedAt: Date.now(),
      });
    }
    return { finished: true };
  },
});
