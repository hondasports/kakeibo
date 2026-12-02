export type ReviewFooterStatusInput = {
  busy: boolean;
  requiredCount: number;
  checkMismatchCount: number;
  recommendationCount: number;
  unresolvedTaxItemCount: number;
  basisConflictItemCount: number;
  amountConfirmed: boolean;
};

/** フッター状態文言を状態優先順で導出する。 */
function resolveReviewStatusText({
  busy,
  requiredCount,
  checkMismatchCount,
  recommendationCount,
  unresolvedTaxItemCount,
  basisConflictItemCount,
  fixCount,
}: ReviewFooterStatusInput & { fixCount: number }) {
  return busy
    ? "処理中です。しばらくお待ちください。"
    : requiredCount > 0
      ? `保存前に修正が必要：${fixCount}件`
      : checkMismatchCount > 0
        ? `修正必須 ${fixCount}件。確認事項を残したまま下書きを保存できます。`
        : basisConflictItemCount > 0
          ? `税込・税抜の不一致 ${basisConflictItemCount}件。該当商品を確認してください。`
          : unresolvedTaxItemCount > 0
            ? `税の確認待ち ${unresolvedTaxItemCount}件。商品ごとに税設定を確認してください。`
            : recommendationCount > 0
              ? "確認事項があります。確認事項を残したまま下書きを保存できます。"
              : "確認結果：計算した金額が一致しています。";
}

/** compact chip用の短い状態文言を状態優先順で導出する。 */
function resolveCompactReviewStatus({
  busy,
  recommendationCount,
  unresolvedTaxItemCount,
  basisConflictItemCount,
  fixCount,
}: Pick<
  ReviewFooterStatusInput,
  "busy" | "recommendationCount" | "unresolvedTaxItemCount" | "basisConflictItemCount"
> & { fixCount: number }) {
  return busy
    ? "処理中"
    : fixCount > 0
      ? `修正必須 ${fixCount}件`
      : basisConflictItemCount > 0
        ? `税込・税抜の不一致 ${basisConflictItemCount}件`
        : unresolvedTaxItemCount > 0
          ? `税の確認待ち ${unresolvedTaxItemCount}件`
          : recommendationCount > 0
            ? "確認事項あり"
            : "金額を確認済み";
}

/** フッター状態文言・通知要否・色・compact表示を導出する。 */
export function resolveReviewFooterStatus(input: ReviewFooterStatusInput) {
  const {
    busy,
    requiredCount,
    checkMismatchCount,
    recommendationCount,
    unresolvedTaxItemCount,
    basisConflictItemCount,
    amountConfirmed,
  } = input;
  const fixCount = requiredCount + checkMismatchCount;
  const statusText = resolveReviewStatusText({ ...input, fixCount });
  const announcesStatus =
    busy ||
    requiredCount > 0 ||
    checkMismatchCount > 0 ||
    basisConflictItemCount > 0 ||
    unresolvedTaxItemCount > 0 ||
    recommendationCount > 0;
  const statusColor =
    requiredCount > 0 || checkMismatchCount > 0
      ? "error.main"
      : recommendationCount > 0
        ? "warning.main"
        : "text.secondary";
  const compactStatus = resolveCompactReviewStatus({ ...input, fixCount });
  return {
    showStatus: busy || !amountConfirmed,
    fixCount,
    statusText,
    announcesStatus,
    statusColor,
    compactStatus,
  };
}
