/** 退会workflowが1トランザクションで処理する関連データの上限。残りは再スケジュールしてboundedに保つ。 */
export const ACCOUNT_DELETION_WORKFLOW_BATCH_SIZE = 25;

/** ユーザーの退会requestを状態確認するときに読む最新件数。 */
export const ACCOUNT_DELETION_REQUEST_SCAN_LIMIT = 25;
