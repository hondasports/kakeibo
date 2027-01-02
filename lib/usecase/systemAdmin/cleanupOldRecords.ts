/**
 * システム管理の通知記録と、完了した招待取消の記録を、保持期限で消すユースケース。
 * どちらも本人の識別子やメールアドレスを持つが、期限を過ぎた後に読む処理は無い。
 *
 * 途中で止まった取消（started）は消さない。Clerk側が取消済みなら、監査ログの確定を再試行できる唯一の記録のため。
 * 取消に失敗したまま招待が期限切れや承諾済みになった started は再試行されず、残り続ける（#2052）。
 * 監査ログ（systemAdminAuditLogs）は操作の証跡なので対象にしない。
 */
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const CLEANUP_BATCH_SIZE = 100;

type SystemAdminCleanupDeps = {
  /** cutoff より前の記録を最大 limit 件消し、消した件数を返す。 */
  deleteNotificationsBefore(cutoff: number, limit: number): Promise<number>;
  deleteRevocationsCompletedBefore(cutoff: number, limit: number): Promise<number>;
  scheduleContinuation(): Promise<void>;
};

export async function cleanupOldSystemAdminRecords(deps: SystemAdminCleanupDeps): Promise<void> {
  const cutoff = Date.now() - RETENTION_MS;
  const notifications = await deps.deleteNotificationsBefore(cutoff, CLEANUP_BATCH_SIZE);
  const revocations = await deps.deleteRevocationsCompletedBefore(cutoff, CLEANUP_BATCH_SIZE);
  if (notifications === CLEANUP_BATCH_SIZE || revocations === CLEANUP_BATCH_SIZE) {
    await deps.scheduleContinuation();
  }
}
