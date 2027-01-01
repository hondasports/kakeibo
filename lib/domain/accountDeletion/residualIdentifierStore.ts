/**
 * 退会後も残るグループのデータから、本人の識別子を取り除くためのストア・ポート（domain interface）。
 * テーブル名とインデックスの対応付けは infrastructure 層が担う。
 */

/**
 * 作成者（createdByUserId）を持つ家計データのテーブル。
 * 監査ログ（managementAuditLogs）は操作の証跡なので対象にしない。
 */
export const ACCOUNT_DELETION_CREATOR_TABLES = [
  "expenseEntries",
  "receipts",
  "recurringEntryRules",
  "aiExpenseDrafts",
  "receiptAnalysisBatches",
] as const;

export type AccountDeletionCreatorTable = (typeof ACCOUNT_DELETION_CREATOR_TABLES)[number];

/** 退会した人が送った招待の invitedByUserId（必須項目）に入れる匿名の値。 */
export const DELETED_USER_PLACEHOLDER_ID = "deleted-user";

/** 各操作は最大 limit 件だけ処理し、処理した件数を返す。0 なら対象は残っていない。 */
export interface AccountDeletionResidualIdentifierStore {
  /** 本人が作成した行の作成者を未設定に戻す。ほかの項目（updatedAt を含む）は変えない。 */
  clearCreator(table: AccountDeletionCreatorTable, userId: string, limit: number): Promise<number>;
  /** 本人が受諾した招待を削除する。 */
  deleteAcceptedInvitations(userId: string, limit: number): Promise<number>;
  /**
   * 本人のメール宛ての招待を削除し、未送信の招待メールを止める。
   * issuedAtOrBefore（アカウントを削除した時刻）より後の招待は、改めて招かれたものなので残す。
   * 同じメールを使う別のアカウントが受諾した招待も残す。
   */
  deleteInvitationsForEmail(
    args: { email: string; userId: string; issuedAtOrBefore: number },
    limit: number,
  ): Promise<number>;
  /**
   * 離脱するグループの、本人宛ての招待を全て削除する。Gmail の別表記も同じ宛先として扱う。
   * 別表記は index で引けないため、グループが分かる離脱の時点で行う。
   */
  deleteGroupInvitationsForEmail(args: {
    groupId: string;
    email: string;
    userId: string;
  }): Promise<void>;
  /** 本人が送った招待の送信者を匿名の値にする。 */
  anonymizeSentInvitations(userId: string, limit: number): Promise<number>;
}
