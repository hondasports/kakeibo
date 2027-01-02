import { RECEIPT_DATA_CONTRACT_VERSION } from "../lib/domain/aiExpenseDrafts/receiptDataContract";
import { entryKindValidator } from "../lib/convex/receipts/validators";
import { recurringFrequencyValidator } from "../lib/convex/recurringRules/validators";
import { savedExpenseSearchKindValidator } from "../lib/convex/savedExpenseSearches/validators";
import { EXPENSE_ENTRY_SOURCES } from "../lib/domain/expenseEntries/expenseEntry";
import {
  SOURCE_DOCUMENT_SOURCE_TYPES,
  SOURCE_DOCUMENT_STATUSES,
} from "../lib/domain/sourceDocuments/sourceDocument";
import { WEEK_SESSION_STATUSES } from "../lib/domain/weekSessions/store";
import { ACCOUNT_DELETION_REQUEST_STATUSES } from "../lib/domain/accountDeletion/request";
import { ACCOUNT_DELETION_GROUP_PURGE_STATUSES } from "../lib/domain/accountDeletion/groupPurgeStore";
import {
  RECEIPT_ANALYSIS_BATCH_STATUSES,
  RECEIPT_ANALYSIS_JOB_STATUSES,
} from "../lib/domain/receiptAnalysisJobs/records";
import { GROUP_LIFECYCLE_STATUSES } from "../lib/domain/groups/lifecycle";
import { GROUP_INVITATION_STATUSES } from "../lib/domain/groups/groupInvitation";
import { GROUP_MEMBERSHIP_STATUSES, GROUP_ROLES } from "../lib/domain/groups/role";
import { LINE_NOTIFICATION_EVENT_OUTCOMES } from "../lib/domain/notifications/records";
import { AI_REVIEW_REQUIRED_NOTIFICATION_TYPE } from "../lib/domain/notifications/model";
import {
  SERVICE_INVITATION_REVOCATION_OPERATION_STATUSES,
  SERVICE_INVITATION_REVOCATION_OPERATION_TYPE,
} from "../lib/domain/systemAdmin/serviceInvitation";
import {
  systemAdminAuditActionValidator,
  systemAdminAuditActorTypeValidator,
  systemAdminAuditResultValidator,
  systemAdminAuditTargetKindValidator,
  systemAdminNotificationActionValidator,
  systemAdminStatusValidator,
} from "../lib/convex/systemAdmin/validators";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  aiExpenseDraftConfidenceValidator,
  aiExpenseDraftDocumentTypeValidator,
  aiExpenseDraftReviewReasonValidator,
  aiExpenseDraftSourceTypeValidator,
  aiExpenseDraftStatusValidator,
  aiExpenseRegistrationModeValidator,
  derivedRegistrationSnapshotValidator,
  markerDefinitionsValidator,
  receiptDraftItemFields,
  receiptInterpretationSnapshotValidator,
  receiptRawObservationValidator,
  receiptTotalResolutionValidator,
  receiptTaxDecisionValidator,
  receiptUserOverrideSnapshotValidator,
  taxConfirmedFieldsValidator,
  taxSummaryValidator,
} from "./aiExpenseDrafts/validators";
import {
  managementAuditActionValidator,
  managementAuditTargetKindValidator,
} from "./groups/lib/managementAuditLogModel";
import {
  groupDeletionCountsValidator,
  groupDeletionSourceValidator,
  groupDeletionStageValidator,
  groupDeletionStatusValidator,
} from "./groups/lib/groupDeletionJobModel";
import {
  emailSuppressionReasonValidator,
  emailWebhookEventTypeValidator,
  transactionalEmailJobStatusValidator,
  transactionalEmailTypeValidator,
} from "./email/model";
import {
  lineLinkAuditActionValidator,
  lineLinkAuditResultValidator,
  lineLinkRequestStatusValidator,
  lineLinkStatusValidator,
} from "./lineLink/model";
import {
  lineImageJobStatusValidator,
  lineImageSkipReasonValidator,
  lineWebhookDeliveryValidator,
  lineWebhookEventTypeValidator,
} from "./lineWebhook/model";
import {
  lineNotificationJobStatusValidator,
  notificationChannelValidator,
  notificationPreferencesValidator,
} from "./notifications/model";

export default defineSchema({
  users: defineTable({
    // userId には Clerk の tokenIdentifier を格納する。
    // 認可キーとして使用し、email は表示・補助用途に限定する。
    userId: v.string(),
    displayName: v.string(),
    email: v.optional(v.string()),
    activeGroupId: v.optional(v.id("groups")),
    // monthlyIncome は月収入（円）。未設定の場合は optional で保持しない。
    monthlyIncome: v.optional(v.number()),
    // 週の開始曜日（0=日曜, 1=月曜, ..., 6=土曜）。未設定の場合は月曜(1)をデフォルトとする。
    weeklyStartDay: v.optional(v.number()),
    // 週の終了曜日（0=日曜, 1=月曜, ..., 6=土曜）。未設定の場合は日曜(0)をデフォルトとする。
    weeklyEndDay: v.optional(v.number()),
    // レシート画像を外部APIへ送信することへのユーザー承認時刻。
    receiptImageExternalApiConsentAcceptedAt: v.optional(v.number()),
    notificationPreferences: v.optional(notificationPreferencesValidator),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    // by_token_identifier: userId フィールド（= Clerk の tokenIdentifier の値）で引く専用インデックス。
    // Issue #8 要件: users には by_token_identifier index を定義する。
    // 旧 by_user_id インデックスはこのインデックスに一本化した。
    .index("by_token_identifier", ["userId"])
    .index("by_email", ["email"])
    .index("by_created_at", ["createdAt"])
    .searchIndex("search_display_name", { searchField: "displayName" })
    .searchIndex("search_email", { searchField: "email" }),

  // LINE LoginはClerk認証を置き換えない外部連携として、tokenIdentifierで所有者を記録する。
  // state/nonceはハッシュのみ保存し、LINE userIdはUI・監査ログへ露出しない。
  lineLinkRequests: defineTable({
    userId: v.string(),
    stateHash: v.string(),
    nonceHash: v.string(),
    codeVerifier: v.string(),
    status: lineLinkRequestStatusValidator,
    expiresAt: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
    claimedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
  })
    .index("by_state_hash", ["stateHash"])
    .index("by_user_id_and_expires_at", ["userId", "expiresAt"])
    .index("by_expires_at", ["expiresAt"]),

  lineAccountLinks: defineTable({
    userId: v.string(),
    lineUserId: v.string(),
    status: lineLinkStatusValidator,
    linkedAt: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
    revokedAt: v.optional(v.number()),
  })
    .index("by_user_id_and_status", ["userId", "status"])
    .index("by_line_user_id_and_status", ["lineUserId", "status"]),

  lineLinkAuditLogs: defineTable({
    userId: v.string(),
    action: lineLinkAuditActionValidator,
    result: lineLinkAuditResultValidator,
    reasonCode: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_user_id", ["userId"]),

  // raw payload・署名・LINE userId・replyTokenはこのテーブルへ保存せず、allowlistだけを保持する。
  // replyTokenはclaimと原子化した案内送信ジョブの引数としてのみ渡す。
  lineWebhookEvents: defineTable({
    webhookEventId: v.string(),
    eventType: lineWebhookEventTypeValidator,
    delivery: lineWebhookDeliveryValidator,
    userId: v.optional(v.string()),
    messageId: v.optional(v.string()),
    // messageText・postbackDataは新しく保存しない。既存の行が30日のcleanupで消えたことを確かめてから外す
    // （先に外すとschema検証が残存行で失敗する）。
    messageText: v.optional(v.string()),
    postbackData: v.optional(v.string()),
    eventTimestamp: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_webhook_event_id", ["webhookEventId"])
    .index("by_user_id_and_created_at", ["userId", "createdAt"])
    .index("by_delivery_and_created_at", ["delivery", "createdAt"])
    .index("by_created_at", ["createdAt"]),

  // 画像本体は保存しない。messageId と処理状態だけを保持し、取得バイナリは action 内の一時値とする。
  lineImageJobs: defineTable({
    webhookEventId: v.string(),
    userId: v.string(),
    messageId: v.string(),
    status: lineImageJobStatusValidator,
    skipReason: v.optional(lineImageSkipReasonValidator),
    draftId: v.optional(v.id("aiExpenseDrafts")),
    // 日次利用枠の消費済みフラグ。消費と同じ transaction で立て、再試行の二重消費を防ぐ。
    analysisQuotaConsumed: v.optional(v.boolean()),
    // 初回に日次利用枠を消費したグループ。再試行の解析対象グループをこの値へ固定する。
    analysisQuotaGroupId: v.optional(v.id("groups")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_webhook_event_id", ["webhookEventId"])
    .index("by_user_id_and_created_at", ["userId", "createdAt"])
    .index("by_created_at", ["createdAt"]),

  // ---------------------------------------------------------------------------
  // グループ管理テーブル（Issue #103: 家族グループへのアクセス変更）
  // ---------------------------------------------------------------------------

  groups: defineTable({
    name: v.string(),
    clerkOrganizationId: v.optional(v.string()),
    // Web のレシート画像解析の日次利用カウント。日本時間の暦日ごとにリセットし、
    // グループ削除と一緒に消えるようテーブル分割せずグループへ埋め込む。
    receiptAnalysisDailyUsage: v.optional(
      v.object({
        jstDate: v.string(),
        count: v.number(),
        updatedAt: v.number(),
      }),
    ),
    defaultCategoriesSeedVersion: v.optional(v.number()),
    monthlyBudgetYen: v.optional(v.number()),
    status: v.optional(v.union(...GROUP_LIFECYCLE_STATUSES.map((value) => v.literal(value)))),
    deletedAt: v.optional(v.number()),
    archivedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_created_at", ["createdAt"])
    .searchIndex("search_name", { searchField: "name" }),

  groupMembers: defineTable({
    groupId: v.id("groups"),
    // userId には Clerk の tokenIdentifier を格納する。
    userId: v.string(),
    role: v.union(...GROUP_ROLES.map((value) => v.literal(value))),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user_id", ["userId"])
    // オーナー保持数の上限判定（ユーザーの owner 行だけを bounded read する）用。
    .index("by_user_id_and_role", ["userId", "role"])
    .index("by_group_id", ["groupId"])
    .index("by_group_id_and_role", ["groupId", "role"])
    .index("by_group_id_and_user_id", ["groupId", "userId"]),

  groupInvitations: defineTable({
    groupId: v.id("groups"),
    email: v.string(),
    token: v.string(),
    status: v.union(...GROUP_INVITATION_STATUSES.map((value) => v.literal(value))),
    invitedByUserId: v.string(),
    clerkInvitationId: v.optional(v.string()),
    deliveryPending: v.optional(v.boolean()),
    acceptedByUserId: v.optional(v.string()),
    acceptedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_group_id", ["groupId"])
    .index("by_email", ["email"])
    // 退会時に、本人が送った招待・受諾した招待を引くために使う。
    .index("by_invited_by_user_id", ["invitedByUserId"])
    .index("by_accepted_by_user_id", ["acceptedByUserId"])
    .index("by_group_id_and_email", ["groupId", "email"])
    .index("by_group_id_and_status", ["groupId", "status"]),

  managementAuditLogs: defineTable({
    groupId: v.id("groups"),
    actorUserId: v.string(),
    action: managementAuditActionValidator,
    targetKind: managementAuditTargetKindValidator,
    targetId: v.optional(v.string()),
    targetLabel: v.optional(v.string()),
    beforeValue: v.optional(v.string()),
    afterValue: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_group_id_and_target_id_and_action", ["groupId", "targetId", "action"])
    .index("by_group_id_and_created_at", ["groupId", "createdAt"])
    .index("by_action_and_created_at", ["action", "createdAt"]),

  systemAdmins: defineTable({
    userId: v.id("users"),
    status: systemAdminStatusValidator,
    createdAt: v.number(),
    updatedAt: v.number(),
    grantedAt: v.number(),
    grantedByUserId: v.optional(v.id("users")),
    grantReason: v.string(),
    revokedAt: v.optional(v.number()),
    revokedByUserId: v.optional(v.id("users")),
    revokeReason: v.optional(v.string()),
  })
    .index("by_user_id", ["userId"])
    .index("by_status", ["status"]),

  systemAdminAuditLogs: defineTable({
    action: systemAdminAuditActionValidator,
    actorType: systemAdminAuditActorTypeValidator,
    actorUserId: v.optional(v.id("users")),
    targetKind: systemAdminAuditTargetKindValidator,
    targetUserId: v.optional(v.id("users")),
    targetDisplayNameSnapshot: v.optional(v.string()),
    sourceUserId: v.optional(v.id("users")),
    sourceUserDisplayNameSnapshot: v.optional(v.string()),
    targetId: v.optional(v.string()),
    reason: v.optional(v.string()),
    queryType: v.optional(v.string()),
    queryHash: v.optional(v.string()),
    resultCount: v.optional(v.number()),
    previousStatus: v.optional(systemAdminStatusValidator),
    newStatus: v.optional(systemAdminStatusValidator),
    sourceGroupId: v.optional(v.id("groups")),
    sourceGroupNameSnapshot: v.optional(v.string()),
    targetGroupId: v.optional(v.id("groups")),
    targetGroupNameSnapshot: v.optional(v.string()),
    beforeMembershipStatus: v.optional(
      v.union(...GROUP_MEMBERSHIP_STATUSES.map((value) => v.literal(value))),
    ),
    afterMembershipStatus: v.optional(
      v.union(...GROUP_MEMBERSHIP_STATUSES.map((value) => v.literal(value))),
    ),
    beforeActiveGroupId: v.optional(v.id("groups")),
    afterActiveGroupId: v.optional(v.id("groups")),
    beforeOwnerCount: v.optional(v.number()),
    afterOwnerCount: v.optional(v.number()),
    beforeNotificationEnabled: v.optional(v.boolean()),
    afterNotificationEnabled: v.optional(v.boolean()),
    result: v.optional(systemAdminAuditResultValidator),
    createdAt: v.number(),
  })
    .index("by_source_group_id_and_target_user_id_and_action_and_result", [
      "sourceGroupId",
      "targetUserId",
      "action",
      "result",
    ])
    .index("by_created_at", ["createdAt"])
    .index("by_action_and_created_at", ["action", "createdAt"])
    .index("by_actor_user_id_and_created_at", ["actorUserId", "createdAt"])
    .index("by_target_user_id_and_created_at", ["targetUserId", "createdAt"])
    .index("by_action_and_actor_user_id_and_created_at", ["action", "actorUserId", "createdAt"])
    .index("by_action_and_target_user_id_and_created_at", ["action", "targetUserId", "createdAt"])
    .index("by_actor_user_id_and_target_user_id_and_created_at", [
      "actorUserId",
      "targetUserId",
      "createdAt",
    ])
    .index("by_action_and_actor_user_id_and_target_user_id_and_created_at", [
      "action",
      "actorUserId",
      "targetUserId",
      "createdAt",
    ])
    .index("by_target_kind_and_target_id_and_created_at", ["targetKind", "targetId", "createdAt"])
    .index("by_source_group_id_and_created_at", ["sourceGroupId", "createdAt"])
    .index("by_target_group_id_and_created_at", ["targetGroupId", "createdAt"]),

  systemAdminInvitationOperations: defineTable({
    operationId: v.string(),
    type: v.literal(SERVICE_INVITATION_REVOCATION_OPERATION_TYPE),
    clerkInvitationId: v.string(),
    email: v.string(),
    actorUserId: v.id("users"),
    reason: v.string(),
    status: v.union(
      ...SERVICE_INVITATION_REVOCATION_OPERATION_STATUSES.map((status) => v.literal(status)),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_operation_id", ["operationId"])
    .index("by_clerk_invitation_id_and_type", ["clerkInvitationId", "type"])
    // completed を完了時刻順に消す cleanup 用
    .index("by_status_and_updated_at", ["status", "updatedAt"]),

  systemAdminInvitationEmailJobCounters: defineTable({
    clerkInvitationId: v.string(),
    nextSequence: v.number(),
    updatedAt: v.number(),
  }).index("by_clerk_invitation_id", ["clerkInvitationId"]),

  systemAdminNotifications: defineTable({
    action: systemAdminNotificationActionValidator,
    recipientUserId: v.optional(v.id("users")),
    // 新しくは書かない（#2052）。保存済みの行が保持期限の cleanup で消えた後に外す。
    recipientEmail: v.optional(v.string()),
    targetUserId: v.optional(v.id("users")),
    // 新しくは書かない（#2052）。同上。
    targetEmailSnapshot: v.optional(v.string()),
    dedupeKey: v.string(),
    payloadJson: v.string(),
    createdAt: v.number(),
  })
    .index("by_dedupe_key", ["dedupeKey"])
    .index("by_recipient_and_created_at", ["recipientUserId", "createdAt"])
    .index("by_recipient_and_target_user_id_and_created_at", [
      "recipientUserId",
      "targetUserId",
      "createdAt",
    ]),

  e2eSystemAdminMembershipFixtures: defineTable({
    prefix: v.string(),
    actorUserId: v.id("users"),
    targetUserId: v.id("users"),
    groupA: v.id("groups"),
    groupB: v.id("groups"),
    createdAt: v.number(),
  }).index("by_prefix", ["prefix"]),

  e2eSystemAdminSearchFixtures: defineTable({
    prefix: v.string(),
    actorUserId: v.id("users"),
    userIds: v.array(v.id("users")),
    groupIds: v.array(v.id("groups")),
    createdAdmin: v.boolean(),
    createdAt: v.number(),
  }).index("by_prefix", ["prefix"]),

  groupDeletionJobs: defineTable({
    targetGroupIdSnapshot: v.string(),
    targetGroupNameSnapshot: v.string(),
    source: groupDeletionSourceValidator,
    actorUserIdSnapshot: v.optional(v.string()),
    status: groupDeletionStatusValidator,
    stage: groupDeletionStageValidator,
    isActive: v.boolean(),
    attemptCount: v.number(),
    maxAttempts: v.number(),
    nextRetryAt: v.optional(v.number()),
    lastErrorCategory: v.optional(v.string()),
    snapshotCursor: v.optional(v.string()),
    failureNotificationHandledAt: v.optional(v.number()),
    failureNotificationAttemptCount: v.optional(v.number()),
    deletedCounts: groupDeletionCountsValidator,
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_target_group_id_snapshot_and_is_active", ["targetGroupIdSnapshot", "isActive"])
    .index("by_status_and_updated_at", ["status", "updatedAt"])
    .index("by_updated_at", ["updatedAt"])
    .index("by_source_and_updated_at", ["source", "updatedAt"]),

  groupDeletionNotificationRecipients: defineTable({
    jobId: v.id("groupDeletionJobs"),
    recipientUserId: v.string(),
    startedHandledAt: v.optional(v.number()),
    completedHandledAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_job_id", ["jobId"])
    .index("by_job_id_and_recipient_user_id", ["jobId", "recipientUserId"])
    .index("by_job_id_and_started_handled_at", ["jobId", "startedHandledAt"])
    .index("by_job_id_and_completed_handled_at", ["jobId", "completedHandledAt"]),

  // ---------------------------------------------------------------------------
  // データテーブル（userId → groupId に変更済み）
  // ---------------------------------------------------------------------------

  sourceDocuments: defineTable({
    groupId: v.id("groups"),
    sourceType: v.union(...SOURCE_DOCUMENT_SOURCE_TYPES.map((value) => v.literal(value))),
    status: v.union(...SOURCE_DOCUMENT_STATUSES.map((value) => v.literal(value))),
    date: v.optional(v.string()),
    totalAmount: v.optional(v.number()),
    shopName: v.optional(v.string()),
    paymentPlace: v.optional(v.string()),
    payeeName: v.optional(v.string()),
    paymentPurpose: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_group_id_and_status_and_created_at", ["groupId", "status", "createdAt"])
    .index("by_group_id_and_date", ["groupId", "date"]),

  expenseEntries: defineTable({
    groupId: v.id("groups"),
    // 作成者はE2E cleanupの削除範囲をテストユーザー自身に限定するために保持する。
    // 既存データとの後方互換性のため optional とする。
    createdByUserId: v.optional(v.string()),
    sourceDocumentId: v.optional(v.id("sourceDocuments")),
    aiExpenseDraftId: v.optional(v.id("aiExpenseDrafts")),
    date: v.string(),
    amount: v.number(),
    // 支出では必須。収入はカテゴリを作らず entryType で区別するため未設定。
    categoryId: v.optional(v.id("categories")),
    title: v.string(),
    memo: v.optional(v.string()),
    entryType: entryKindValidator,
    source: v.union(...EXPENSE_ENTRY_SOURCES.map((value) => v.literal(value))),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    // 退会時に、脱退済みのグループも含めて本人の作成者を消すために使う。
    .index("by_created_by_user_id", ["createdByUserId"])
    .index("by_group_id_and_date", ["groupId", "date"])
    .index("by_group_id_and_created_by_user_id", ["groupId", "createdByUserId"])
    .index("by_group_id_and_category_id_and_date", ["groupId", "categoryId", "date"])
    .index("by_group_id_and_source_document_id", ["groupId", "sourceDocumentId"])
    .index("by_group_id_and_ai_expense_draft_id", ["groupId", "aiExpenseDraftId"]),

  recurringEntryRules: defineTable({
    groupId: v.id("groups"),
    createdByUserId: v.optional(v.string()),
    kind: entryKindValidator,
    title: v.string(),
    amountYen: v.number(),
    // 支出の場合に必須。収入はカテゴリを持たないため optional。
    categoryId: v.optional(v.id("categories")),
    shopName: v.optional(v.string()),
    memo: v.optional(v.string()),
    frequency: recurringFrequencyValidator,
    dayOfWeek: v.optional(v.number()),
    dayOfMonth: v.optional(v.number()),
    active: v.boolean(),
    // 最後に登録した発生日（YYYY-MM-DD）。同じ発生日の二重登録を防ぐ。
    registeredForDates: v.optional(v.array(v.string())),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    // 退会時に、脱退済みのグループも含めて本人の作成者を消すために使う。
    .index("by_created_by_user_id", ["createdByUserId"])
    .index("by_group_id", ["groupId"]),

  // 入力画面で再利用する「お気に入りの支出項目」。個人単位×所属グループで保持する。
  entryFavorites: defineTable({
    userId: v.string(),
    groupId: v.id("groups"),
    title: v.string(),
    categoryId: v.id("categories"),
    amountYen: v.number(),
    memo: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user_id_and_group_id", ["userId", "groupId"])
    .index("by_group_id", ["groupId"]),

  // 履歴検索の「保存した検索（saved）」と「最近の検索（recent）」。個人単位×所属グループで保持する。
  savedExpenseSearches: defineTable({
    userId: v.string(),
    groupId: v.id("groups"),
    kind: savedExpenseSearchKindValidator,
    name: v.optional(v.string()),
    query: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user_id_and_group_id_and_kind", ["userId", "groupId", "kind"])
    .index("by_group_id", ["groupId"]),

  receipts: defineTable({
    groupId: v.id("groups"),
    // 既存データとの後方互換性を保ちつつ、E2E cleanupの削除範囲を限定する。
    createdByUserId: v.optional(v.string()),
    date: v.string(),
    // type は支出(expense) / 収入(income) を区別する。既存レコードとの後方互換のため optional とする。
    type: v.optional(entryKindValidator),
    // shopName は支出の場合に使用する。後方互換のため optional とする。
    shopName: v.optional(v.string()),
    // bankName は収入の場合に使用する。
    bankName: v.optional(v.string()),
    amountYen: v.number(),
    categoryId: v.id("categories"),
    // memo は任意入力のため optional とする。
    memo: v.optional(v.string()),
    weekStartDate: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    // 退会時に、脱退済みのグループも含めて本人の作成者を消すために使う。
    .index("by_created_by_user_id", ["createdByUserId"])
    .index("by_group_id_and_week_start_date", ["groupId", "weekStartDate"])
    .index("by_group_id_and_created_by_user_id", ["groupId", "createdByUserId"])
    .index("by_group_id_and_date", ["groupId", "date"]),

  weekSessions: defineTable({
    groupId: v.id("groups"),
    weekStartDate: v.string(),
    weekEndDate: v.string(),
    // reviewMemo は週次セッション完了時のみ入力するため optional とする。
    reviewMemo: v.optional(v.string()),
    status: v.union(...WEEK_SESSION_STATUSES.map((value) => v.literal(value))),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_group_id_and_week_start_date", ["groupId", "weekStartDate"]),

  categories: defineTable({
    groupId: v.id("groups"),
    name: v.string(),
    description: v.optional(v.string()),
    color: v.string(),
    isActive: v.boolean(),
    sortOrder: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_group_id_and_is_active_and_sort_order", ["groupId", "isActive", "sortOrder"])
    .index("by_group_id_and_sort_order", ["groupId", "sortOrder"]),

  aiExpenseDrafts: defineTable({
    groupId: v.id("groups"),
    // E2E cleanupで他メンバーの下書きを削除しないための作成者識別子。
    createdByUserId: v.optional(v.string()),
    sourceType: aiExpenseDraftSourceTypeValidator,
    status: aiExpenseDraftStatusValidator,
    documentType: aiExpenseDraftDocumentTypeValidator,
    // 既存の dev 下書きに残っている画像ファイル名。新規コードでは必須にしない。
    imageFileName: v.optional(v.string()),
    shopName: v.optional(v.string()),
    paymentPlace: v.optional(v.string()),
    payeeName: v.optional(v.string()),
    paymentPurpose: v.optional(v.string()),
    date: v.optional(v.string()),
    amountYen: v.optional(v.number()),
    taxSummaries: v.optional(v.array(taxSummaryValidator)),
    receiptTotalResolution: v.optional(receiptTotalResolutionValidator),
    receiptTaxDecision: v.optional(receiptTaxDecisionValidator),
    // v1以前の下書きを読み続けるためoptional。新規解析だけがv1をdual-writeする。
    receiptDataContractVersion: v.optional(v.literal(RECEIPT_DATA_CONTRACT_VERSION)),
    rawObservation: v.optional(receiptRawObservationValidator),
    receiptInterpretation: v.optional(receiptInterpretationSnapshotValidator),
    receiptUserOverride: v.optional(receiptUserOverrideSnapshotValidator),
    // 未設定の既存下書きは detailed として扱う。
    registrationMode: v.optional(aiExpenseRegistrationModeValidator),
    derivedRegistration: v.optional(derivedRegistrationSnapshotValidator),
    markerDefinitions: v.optional(markerDefinitionsValidator),
    categoryId: v.optional(v.id("categories")),
    confidence: aiExpenseDraftConfidenceValidator,
    // 既存の dev 下書きには warnings が無いものがあるため optional とする。
    warnings: v.optional(v.array(v.string())),
    reviewReasons: v.array(aiExpenseDraftReviewReasonValidator),
    // 一覧の明細 N+1 解消用の保存サマリ（Issue #1062）。
    // 無い下書きは一覧で明細を読まず、未解決として扱う。
    listSummary: v.optional(
      v.object({
        amountAndTaxResolved: v.boolean(),
        itemSummary: v.optional(
          v.object({
            itemTotalYen: v.number(),
            itemDifferenceYen: v.optional(v.number()),
            hasUncategorizedItems: v.boolean(),
            hasLowConfidenceItems: v.boolean(),
            categoryAggregates: v.array(
              v.object({ categoryId: v.string(), amountYen: v.number() }),
            ),
          }),
        ),
      }),
    ),
    registeredReceiptId: v.optional(v.id("receipts")),
    // 一覧 index に乗せるため derivedRegistration.registeredAt と同じ値を保持する。
    // backfill 完了前の登録済み下書きは未設定のまま残り得る。
    registeredAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    // 退会時に、脱退済みのグループも含めて本人の作成者を消すために使う。
    .index("by_created_by_user_id", ["createdByUserId"])
    .index("by_group_id_and_status_and_created_at", ["groupId", "status", "createdAt"])
    .index("by_group_id_and_created_by_user_id", ["groupId", "createdByUserId"])
    .index("by_group_id_and_created_at", ["groupId", "createdAt"])
    .index("by_group_id_and_registered_receipt_id", ["groupId", "registeredReceiptId"])
    .index("by_group_id_and_status_and_registered_at", ["groupId", "status", "registeredAt"]),

  aiExpenseDraftItems: defineTable({
    discountTargetItemId: v.optional(v.id("aiExpenseDraftItems")),
    groupId: v.id("groups"),
    draftId: v.id("aiExpenseDrafts"),
    ...receiptDraftItemFields,
    taxConfirmedFields: v.optional(taxConfirmedFieldsValidator),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_draft_id", ["draftId"])
    .index("by_group_id_and_draft_id", ["groupId", "draftId"]),

  receiptAnalysisBatches: defineTable({
    groupId: v.id("groups"),
    createdByUserId: v.optional(v.string()),
    totalCount: v.number(),
    processedCount: v.number(),
    status: v.union(...RECEIPT_ANALYSIS_BATCH_STATUSES.map((value) => v.literal(value))),
    aiReviewNotificationScheduledAt: v.optional(v.number()),
    aiReviewLineNotificationConsumedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    // 退会時に、脱退済みのグループも含めて本人の作成者を消すために使う。
    .index("by_created_by_user_id", ["createdByUserId"])
    .index("by_group_id_and_status", ["groupId", "status"])
    .index("by_group_id_and_created_by_user_id", ["groupId", "createdByUserId"])
    .index("by_group_id_and_created_at", ["groupId", "createdAt"]),

  receiptAnalysisImageJobs: defineTable({
    batchId: v.id("receiptAnalysisBatches"),
    groupId: v.id("groups"),
    imageIndex: v.number(),
    fileName: v.string(),
    status: v.union(...RECEIPT_ANALYSIS_JOB_STATUSES.map((value) => v.literal(value))),
    draftId: v.optional(v.id("aiExpenseDrafts")),
    error: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_batch_id", ["batchId"])
    .index("by_group_id_and_status", ["groupId", "status", "createdAt"])
    .index("by_group_id_and_created_at", ["groupId", "createdAt"])
    .index("by_draft_id", ["draftId"])
    .index("by_status_and_updated_at", ["status", "updatedAt"]),

  transactionalEmailJobs: defineTable({
    templateType: transactionalEmailTypeValidator,
    payloadJson: v.string(),
    recipientEmail: v.string(),
    normalizedRecipientEmail: v.string(),
    subject: v.string(),
    businessDedupeKey: v.optional(v.string()),
    invitationJobSequence: v.optional(v.number()),
    cancelRequestedAt: v.optional(v.number()),
    recipientUserId: v.optional(v.string()),
    html: v.optional(v.string()),
    text: v.optional(v.string()),
    provider: v.string(),
    status: transactionalEmailJobStatusValidator,
    providerMessageId: v.optional(v.string()),
    lastProviderEventAt: v.optional(v.number()),
    lastVerifiedProviderEventAt: v.optional(v.number()),
    attemptCount: v.number(),
    maxAttempts: v.number(),
    nextRetryAt: v.optional(v.number()),
    errorMessage: v.optional(v.string()),
    errorCode: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status_and_updated_at", ["status", "updatedAt"])
    .index("by_provider_message_id", ["providerMessageId"])
    .index("by_normalized_recipient_email", ["normalizedRecipientEmail"])
    .index("by_next_retry_at", ["nextRetryAt"])
    .index("by_business_dedupe_key", ["businessDedupeKey"]),

  notificationSettings: defineTable({
    type: transactionalEmailTypeValidator,
    channel: notificationChannelValidator,
    enabled: v.boolean(),
    updatedByUserId: v.id("users"),
    updatedAt: v.number(),
  }).index("by_type_and_channel", ["type", "channel"]),

  lineNotificationJobs: defineTable({
    userId: v.string(),
    batchId: v.id("receiptAnalysisBatches"),
    type: v.literal(AI_REVIEW_REQUIRED_NOTIFICATION_TYPE),
    pendingCount: v.number(),
    linkId: v.id("lineAccountLinks"),
    linkedAtSnapshot: v.number(),
    lineUserIdSnapshot: v.string(),
    text: v.string(),
    status: lineNotificationJobStatusValidator,
    attemptCount: v.number(),
    retryKey: v.optional(v.string()),
    leaseUntil: v.optional(v.number()),
    firstAttemptAt: v.optional(v.number()),
    nextRetryAt: v.optional(v.number()),
    providerRequestId: v.optional(v.string()),
    errorCode: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_batch_id", ["batchId"])
    .index("by_user_id_and_created_at", ["userId", "createdAt"])
    .index("by_status_and_updated_at", ["status", "updatedAt"])
    .index("by_status_and_next_retry_at", ["status", "nextRetryAt"])
    .index("by_status_and_lease_until", ["status", "leaseUntil"]),

  lineNotificationEvents: defineTable({
    userId: v.string(),
    batchId: v.id("receiptAnalysisBatches"),
    type: v.literal(AI_REVIEW_REQUIRED_NOTIFICATION_TYPE),
    dedupeKey: v.string(),
    outcome: v.union(...LINE_NOTIFICATION_EVENT_OUTCOMES.map((value) => v.literal(value))),
    reason: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_dedupe_key", ["dedupeKey"])
    .index("by_user_id_and_created_at", ["userId", "createdAt"])
    .index("by_created_at", ["createdAt"]),

  emailSuppressions: defineTable({
    email: v.string(),
    normalizedEmail: v.string(),
    reason: emailSuppressionReasonValidator,
    source: v.optional(v.string()),
    providerMessageId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_normalized_email", ["normalizedEmail"])
    .index("by_provider_message_id", ["providerMessageId"]),

  emailWebhookEvents: defineTable({
    svixId: v.string(),
    provider: v.string(),
    eventType: emailWebhookEventTypeValidator,
    providerMessageId: v.optional(v.string()),
    recipientEmail: v.optional(v.string()),
    payloadJson: v.string(),
    eventCreatedAt: v.optional(v.number()),
    appliedAt: v.optional(v.number()),
    processedAt: v.number(),
    createdAt: v.number(),
  })
    .index("by_svix_id", ["svixId"])
    .index("by_provider_message_id_and_event_created_at", ["providerMessageId", "eventCreatedAt"])
    .index("by_processed_at", ["processedAt"]),

  accountDeletionRequests: defineTable({
    userId: v.string(),
    clerkUserId: v.string(),
    recipientEmailSnapshot: v.optional(v.string()),
    status: v.union(...ACCOUNT_DELETION_REQUEST_STATUSES.map((value) => v.literal(value))),
    leftGroupCount: v.number(),
    deletedGroupCount: v.number(),
    attemptCount: v.number(),
    maxAttempts: v.number(),
    nextRetryAt: v.optional(v.number()),
    lastErrorCode: v.optional(v.string()),
    lastErrorMessage: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    identityDeletedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    preparationCursor: v.optional(v.string()),
    preparationCompletedAt: v.optional(v.number()),
  })
    .index("by_user_id", ["userId"])
    .index("by_status_and_updated_at", ["status", "updatedAt"])
    .index("by_status_and_identity_deleted_at", ["status", "identityDeletedAt"])
    .index("by_next_retry_at", ["nextRetryAt"]),

  accountDeletionGroupPurges: defineTable({
    requestId: v.id("accountDeletionRequests"),
    groupDeletionJobId: v.id("groupDeletionJobs"),
    targetGroupIdSnapshot: v.string(),
    targetGroupNameSnapshot: v.string(),
    status: v.union(...ACCOUNT_DELETION_GROUP_PURGE_STATUSES.map((value) => v.literal(value))),
    lastErrorCode: v.optional(v.string()),
    lastErrorMessage: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_request_id", ["requestId"])
    .index("by_request_id_and_status", ["requestId", "status"])
    .index("by_group_deletion_job_id", ["groupDeletionJobId"]),
});
