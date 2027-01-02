import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "cleanup email records",
  { hours: 24 },
  internal.email.cleanup.cleanupOldEmailRecords,
  {},
);

crons.interval(
  "cleanup LINE webhook events",
  { hours: 24 },
  internal.lineWebhook.cleanup.cleanupOldEvents,
  {},
);

crons.interval(
  "cleanup completed account deletion requests",
  { hours: 24 },
  internal.accountDeletion.cleanupCompletedRequests,
  {},
);

crons.interval(
  "cleanup old system admin records",
  { hours: 24 },
  internal.systemAdminCleanup.cleanupOldRecords,
  {},
);

// Clerk 削除済みで failed の退会リクエストを再駆動（identityDeletedAt から 14 日まで・1 回 10 件）。
// 完了処理の途中で止まった退会リクエストの続きも予約する。
crons.interval(
  "recover stranded account deletion requests",
  { hours: 6 },
  internal.accountDeletion.recoverStrandedRequests,
  {},
);

crons.interval(
  "recover stale LINE notification jobs",
  { minutes: 1 },
  internal.notifications.internal.recoverStaleLineNotificationJobs,
  {},
);

crons.interval(
  "recover stale receipt analysis jobs",
  { minutes: 5 },
  internal.receiptAnalysisJobs.internal.recoverStaleReceiptAnalysisJobs,
  {},
);

crons.interval(
  "cleanup LINE notification jobs",
  { hours: 24 },
  internal.notifications.cleanup.cleanupOldLineNotificationJobs,
  {},
);

// E2E 残滓（memberless groups と orphan 運用レコード）の日次掃除。
// 内部で APP_ENV=development を確認するため、production では no-op。
crons.interval("purge e2e orphan data", { hours: 24 }, internal.e2ePurge.runOrphanPurge, {});

export default crons;
