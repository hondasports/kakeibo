import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const item = v.object({
  id: v.string(),
  itemName: v.string(),
  amountYen: v.number(),
  categoryId: v.optional(v.string()),
  memo: v.optional(v.string()),
  lineType: v.optional(v.string()),
  discountTargetItemId: v.optional(v.string()),
  printedAmountYen: v.optional(v.number()),
  amountBasis: v.optional(v.string()),
  taxRatePercent: v.optional(v.union(v.number(), v.null())),
  allocatedTaxYen: v.optional(v.number()),
  normalizedAmountYen: v.optional(v.number()),
  taxResolutionStatus: v.optional(v.string()),
  taxReviewReasons: v.optional(v.array(v.string())),
  taxConfirmedFields: v.optional(v.array(v.string())),
});

const draft = v.object({
  revision: v.number(),
  documentType: v.string(),
  shopName: v.optional(v.string()),
  paymentPlace: v.optional(v.string()),
  payeeName: v.optional(v.string()),
  paymentPurpose: v.optional(v.string()),
  date: v.optional(v.string()),
  amountYen: v.optional(v.number()),
  categoryId: v.optional(v.string()),
  registrationMode: v.string(),
  confidence: v.object({
    documentType: v.optional(v.number()),
    shopName: v.optional(v.number()),
    paymentPlace: v.optional(v.number()),
    payeeName: v.optional(v.number()),
    paymentPurpose: v.optional(v.number()),
    date: v.optional(v.number()),
    amountYen: v.optional(v.number()),
    categoryId: v.optional(v.number()),
  }),
  warnings: v.array(v.string()),
  reviewReasons: v.array(v.string()),
  multiCategoryConfirmed: v.optional(v.boolean()),
  items: v.array(item),
});

const question = v.object({
  id: v.string(),
  reason: v.string(),
  field: v.string(),
  itemId: v.optional(v.string()),
});

export default defineSchema({
  labRuntimeMarkers: defineTable({
    key: v.string(),
    createdAt: v.number(),
  }).index("by_key", ["key"]),
  labReviewGroups: defineTable({
    label: v.string(),
    createdAt: v.number(),
  }),
  labReviewMembers: defineTable({
    userId: v.string(),
    groupId: v.id("labReviewGroups"),
    capabilityHash: v.string(),
    expiresAt: v.number(),
    createdAt: v.number(),
  })
    .index("by_capability_hash", ["capabilityHash"])
    .index("by_group_and_user", ["groupId", "userId"]),
  labReviewSessions: defineTable({
    ownerId: v.string(),
    groupId: v.id("labReviewGroups"),
    threadId: v.optional(v.string()),
    revision: v.number(),
    lastContextRevision: v.number(),
    activeRequestId: v.optional(v.string()),
    lastRequestId: v.optional(v.string()),
    status: v.union(
      v.literal("reviewing"),
      v.literal("ready"),
      v.literal("confirming"),
      v.literal("registered"),
    ),
    draft,
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner_and_group", ["ownerId", "groupId"])
    .index("by_thread", ["threadId"]),
  labReviewEvents: defineTable({
    sessionId: v.id("labReviewSessions"),
    revision: v.number(),
    operationId: v.string(),
    source: v.union(v.literal("user"), v.literal("assistant"), v.literal("system")),
    changes: v.any(),
    createdAt: v.number(),
  })
    .index("by_session_and_revision", ["sessionId", "revision"])
    .index("by_session_and_operation", ["sessionId", "operationId"]),
  labReviewQuestions: defineTable({
    sessionId: v.id("labReviewSessions"),
    question,
    revision: v.number(),
    updatedAt: v.number(),
  }).index("by_session", ["sessionId"]),
  labReviewProposals: defineTable({
    sessionId: v.id("labReviewSessions"),
    requestId: v.string(),
    expectedRevision: v.number(),
    commands: v.any(),
    status: v.union(v.literal("pending"), v.literal("applied"), v.literal("stale")),
    createdAt: v.number(),
  })
    .index("by_session_and_request", ["sessionId", "requestId"])
    .index("by_session_and_status_and_created_at", ["sessionId", "status", "createdAt"]),
  labReviewRequests: defineTable({
    sessionId: v.id("labReviewSessions"),
    requestId: v.string(),
    kind: v.union(v.literal("message"), v.literal("continue")),
    expectedRevision: v.number(),
    status: v.union(
      v.literal("active"),
      v.literal("completed"),
      v.literal("stale"),
      v.literal("failed"),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_session_and_request", ["sessionId", "requestId"]),
  labReviewUsage: defineTable({
    memberId: v.id("labReviewMembers"),
    windowStart: v.number(),
    count: v.number(),
    lastRequestAt: v.number(),
  }).index("by_member", ["memberId"]),
  labReviewRegistrations: defineTable({
    sessionId: v.id("labReviewSessions"),
    confirmedRevision: v.number(),
    snapshot: draft,
    registeredAt: v.number(),
  }).index("by_session", ["sessionId"]),
});
