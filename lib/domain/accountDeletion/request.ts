/**
 * accountDeletionRequests のドメイン型（domain interface）。
 * Convex の generated 型には依存せず、ID は string として扱う。
 */
export const ACCOUNT_DELETION_REQUEST_STATUSES = [
  "requested",
  "preparing_groups",
  "purging_groups",
  "deleting_identity",
  "retry_wait",
  "identity_deleted",
  "finalization_retry_wait",
  "completed",
  "failed",
] as const;

export type AccountDeletionRequestStatus = (typeof ACCOUNT_DELETION_REQUEST_STATUSES)[number];

/** advanceAccountDeletionPurge の進捗結果の全値。 */
export const ACCOUNT_DELETION_PURGE_OUTCOMES = ["waiting", "ready", "failed"] as const;

export type AccountDeletionPurgeOutcome = (typeof ACCOUNT_DELETION_PURGE_OUTCOMES)[number];

/** accountDeletionRequests ドキュメントのフィールド（書き込み用。id は採番前のため含まない）。 */
type AccountDeletionRequestFields = {
  userId: string;
  clerkUserId: string;
  recipientEmailSnapshot?: string;
  status: AccountDeletionRequestStatus;
  leftGroupCount: number;
  deletedGroupCount: number;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt?: number;
  lastErrorCode?: string;
  lastErrorMessage?: string;
  createdAt: number;
  updatedAt: number;
  identityDeletedAt?: number;
  completedAt?: number;
  preparationCursor?: string;
  preparationCompletedAt?: number;
};

/** 永続化済みの accountDeletionRequests レコード。読み取り結果では id が必須。 */
export type AccountDeletionRequestRecord = AccountDeletionRequestFields & { id: string };

export interface AccountDeletionRequestReader {
  /** ID で削除リクエストを1件取得する。 */
  get(requestId: string): Promise<AccountDeletionRequestRecord | null>;
  /** ユーザーのリクエストを bounded 件数まで取得する。 */
  listByUser(userId: string, limit: number): Promise<AccountDeletionRequestRecord[]>;
}

export interface AccountDeletionRequestStore extends AccountDeletionRequestReader {
  /** 新規保存し、採番された ID を返す。 */
  insert(fields: AccountDeletionRequestFields): Promise<string>;
  /** 既存ドキュメントへ部分更新する。 */
  patch(requestId: string, fields: Partial<AccountDeletionRequestFields>): Promise<void>;
  /** completed かつ updatedAt が cutoff より古いリクエストを最大 limit 件取得する。 */
  listCompletedBefore(cutoff: number, limit: number): Promise<AccountDeletionRequestRecord[]>;
  /**
   * failed かつ identityDeletedAt が cutoff より新しい（含まない）リクエストを、identityDeletedAt の古い順に最大 limit 件取得する。
   * identityDeletedAt 未設定の failed（本人が再試行できる行）は読まない。
   */
  listFailedIdentityDeletedAfter(
    cutoff: number,
    limit: number,
  ): Promise<AccountDeletionRequestRecord[]>;
  /**
   * failed かつ identityDeletedAt が cutoff 以前のリクエストを、identityDeletedAt の古い順に最大 limit 件取得する。
   * identityDeletedAt 未設定の failed は読まない。
   */
  listFailedIdentityDeletedAtOrBefore(
    cutoff: number,
    limit: number,
  ): Promise<AccountDeletionRequestRecord[]>;
  /** 指定した status のまま updatedAt が cutoff より古いリクエストを、古い順に最大 limit 件取得する。 */
  listIdleSince(
    status: AccountDeletionRequestStatus,
    cutoff: number,
    limit: number,
  ): Promise<AccountDeletionRequestRecord[]>;
  /** リクエストを物理削除する。 */
  delete(requestId: string): Promise<void>;
}
